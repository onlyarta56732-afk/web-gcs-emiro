import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useRos } from '../../context/RosContext';
import styles from './VideoFeed.module.css';

// ─── Config ──────────────────────────────────────────────────────────────────
const DRONE_CAMERAS = [
  { id: 0, port: 8080, label: 'Cam 1' },
  { id: 1, port: 8081, label: 'Cam 2' },
];

const WIDTH  = 720;
const HEIGHT = 405;
const FPS    = 30;
const STREAM_PATH = `/?action=stream&width=${WIDTH}&height=${HEIGHT}&fps=${FPS}`;

const PYTHON_SERVER = 'http://localhost:5000';

// ─── Sources ─────────────────────────────────────────────────────────────────
// 'drone'  → MJPEG dari Jetson
// 'webcam' → getUserMedia() langsung di browser
// 'depth'  → RealSense MJPEG dari Python server
// 'local'  → Python server webcam (legacy)

const VideoFeed = () => {
  const { isConnected, rosUrl, connectionIP } = useRos();

  // ── Source & Mode ──────────────────────────────────────────────────────────
  const [videoSource, setVideoSource] = useState('webcam');
  const [yoloEnabled, setYoloEnabled]   = useState(false);
  const [yoloModel,   setYoloModel]     = useState('best');

  // ── Drone State ────────────────────────────────────────────────────────────
  const [baseIP,              setBaseIP]              = useState('');
  const [workingCameras,      setWorkingCameras]      = useState({});
  const [streamKey,           setStreamKey]           = useState(Date.now());

  // ── Webcam State ───────────────────────────────────────────────────────────
  const [webcamActive,        setWebcamActive]        = useState(false);
  const [webcamError,         setWebcamError]         = useState('');
  const [webcamDevices,       setWebcamDevices]       = useState([]);
  const [selectedDeviceId,    setSelectedDeviceId]    = useState('');

  // ── YOLO Overlay (webcam mode) ─────────────────────────────────────────────
  const [yoloOverlaySrc,     setYoloOverlaySrc]      = useState(null);
  const [yoloDetections,     setYoloDetections]      = useState([]);
  const [yoloFps,            setYoloFps]             = useState(0);

  // ── Common UI ──────────────────────────────────────────────────────────────
  const [cameraEnabled,   setCameraEnabled]   = useState(false);
  const [isRecording,     setIsRecording]     = useState(false);
  const [isFullscreen,    setIsFullscreen]    = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);

  // ── Refs ───────────────────────────────────────────────────────────────────
  const containerRef   = useRef(null);
  const videoRef       = useRef(null);      // <video> for webcam getUserMedia
  const imgRefs        = useRef({});        // <img> for MJPEG streams
  const canvasRef      = useRef(null);      // hidden canvas for YOLO frame grab
  const timerRef       = useRef(null);
  const mountedRef     = useRef(true);
  const yoloLoopRef    = useRef(null);
  const mediaRecorderRefs   = useRef({});
  const recordedChunksRefs  = useRef({});
  const recordCanvasRefs    = useRef({});
  const recordLoopRefs      = useRef({});
  const isRecordingRef      = useRef(false);
  const streamRef      = useRef(null);      // MediaStream from getUserMedia

  // ── 1. Resolve Drone IP ────────────────────────────────────────────────────
  useEffect(() => {
    if (!isConnected) { setBaseIP(''); return; }
    if (connectionIP) { setBaseIP(connectionIP); return; }
    if (rosUrl) {
      const match = rosUrl.match(/ws:\/\/([^:]+):/) || rosUrl.match(/ws:\/\/([^\s/]+)/);
      if (match?.[1]) setBaseIP(match[1]);
    }
  }, [isConnected, rosUrl, connectionIP]);

  // ── 2. Cleanup on unmount ──────────────────────────────────────────────────
  useEffect(() => {
    mountedRef.current = true;
    const handleFs = () => {
      const isFull = document.fullscreenElement || document.webkitFullscreenElement;
      if (mountedRef.current) setIsFullscreen(!!isFull);
    };
    document.addEventListener('fullscreenchange', handleFs);

    return () => {
      mountedRef.current = false;
      isRecordingRef.current = false;
      if (timerRef.current) clearInterval(timerRef.current);
      if (yoloLoopRef.current) cancelAnimationFrame(yoloLoopRef.current);
      Object.values(recordLoopRefs.current).forEach(id => id && cancelAnimationFrame(id));
      Object.keys(mediaRecorderRefs.current).forEach(k => {
        const r = mediaRecorderRefs.current[k];
        if (r && r.state !== 'inactive') try { r.stop(); } catch(e) {}
      });
      Object.values(imgRefs.current).forEach(img => { if (img) img.src = ''; });
      stopWebcam();
      document.removeEventListener('fullscreenchange', handleFs);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── 3. Enumerate camera devices ───────────────────────────────────────────
  const enumerateDevices = useCallback(async () => {
    try {
      // Request permission first so labels are populated
      const tempStream = await navigator.mediaDevices.getUserMedia({ video: true });
      tempStream.getTracks().forEach(t => t.stop());
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoCams = devices.filter(d => d.kind === 'videoinput');
      setWebcamDevices(videoCams);
      if (videoCams.length > 0 && !selectedDeviceId) {
        setSelectedDeviceId(videoCams[0].deviceId);
      }
    } catch (err) {
      console.warn('enumerateDevices:', err);
    }
  }, [selectedDeviceId]);

  useEffect(() => {
    if (videoSource === 'webcam') enumerateDevices();
  }, [videoSource, enumerateDevices]);

  // ── 4. Start / Stop Webcam ────────────────────────────────────────────────
  const startWebcam = useCallback(async (deviceId) => {
    stopWebcam();
    setWebcamError('');
    try {
      const constraints = {
        video: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          width:  { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
        }
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setWebcamActive(true);
    } catch (err) {
      setWebcamError(`Webcam error: ${err.message}`);
      setWebcamActive(false);
    }
  }, []);

  const stopWebcam = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setWebcamActive(false);
    stopYoloLoop();
  };

  // ── 5. YOLO inference loop (webcam only) ──────────────────────────────────
  const YOLO_INTERVAL_MS = 200; // ~5 FPS inference

  const startYoloLoop = useCallback(() => {
    if (!yoloEnabled || videoSource !== 'webcam') return;
    let lastTs = 0;
    let frameCount = 0;
    let fpsTs = performance.now();

    const loop = async (ts) => {
      if (!mountedRef.current) return;
      yoloLoopRef.current = requestAnimationFrame(loop);

      if (ts - lastTs < YOLO_INTERVAL_MS) return;
      lastTs = ts;

      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;

      const ctx = canvas.getContext('2d');
      canvas.width  = video.videoWidth  || 640;
      canvas.height = video.videoHeight || 360;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const b64 = canvas.toDataURL('image/jpeg', 0.7).split(',')[1];
      try {
        const res = await fetch(`${PYTHON_SERVER}/yolo_snap`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: b64, model: yoloModel }),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (mountedRef.current) {
          setYoloOverlaySrc(data.image);
          setYoloDetections(data.detections || []);
          frameCount++;
          const now = performance.now();
          if (now - fpsTs >= 1000) {
            setYoloFps(frameCount);
            frameCount = 0;
            fpsTs = now;
          }
        }
      } catch (_) { /* server offline */ }
    };

    yoloLoopRef.current = requestAnimationFrame(loop);
  }, [yoloEnabled, videoSource, yoloModel]);

  const stopYoloLoop = () => {
    if (yoloLoopRef.current) {
      cancelAnimationFrame(yoloLoopRef.current);
      yoloLoopRef.current = null;
    }
    setYoloOverlaySrc(null);
    setYoloDetections([]);
  };

  // Restart YOLO loop when toggle/model changes
  useEffect(() => {
    if (yoloEnabled && webcamActive && videoSource === 'webcam') {
      startYoloLoop();
    } else {
      stopYoloLoop();
    }
    return stopYoloLoop;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yoloEnabled, webcamActive, videoSource, yoloModel]);

  // ── 6. Enable / Disable camera (main toggle) ──────────────────────────────
  const handleToggleCamera = () => {
    if (cameraEnabled) {
      // Turn off
      setCameraEnabled(false);
      if (videoSource === 'webcam') stopWebcam();
    } else {
      // Turn on
      setCameraEnabled(true);
      if (videoSource === 'webcam') startWebcam(selectedDeviceId);
    }
  };

  // Switch source: stop webcam if leaving webcam mode
  const handleSourceChange = (newSource) => {
    if (videoSource === 'webcam' && newSource !== 'webcam') stopWebcam();
    setVideoSource(newSource);
    setYoloEnabled(false);
    setCameraEnabled(false);
    setWorkingCameras({});
    setStreamKey(Date.now());
    if (newSource !== 'webcam') setYoloOverlaySrc(null);
  };

  // ── 7. Snapshot ───────────────────────────────────────────────────────────
  const saveBlobToDisk = async (blob, filename) => {
    if (window.require && window.process?.type) {
      try {
        const fs   = window.require('fs');
        const path = window.require('path');
        const os   = window.require('os');
        const buf  = Buffer.from(await blob.arrayBuffer());
        const dir  = path.join(os.homedir(), 'Downloads', 'GCS_Media');
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        window.require('fs').promises.writeFile(path.join(dir, filename), buf).catch(console.error);
        return;
      } catch(e) { console.error(e); }
    }
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: filename });
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 100);
  };

  const handleSnapshot = () => {
    // Webcam snapshot
    if (videoSource === 'webcam') {
      const video = videoRef.current;
      if (!video || !webcamActive) { alert('Aktifkan webcam dahulu.'); return; }
      const cv = document.createElement('canvas');
      cv.width = video.videoWidth; cv.height = video.videoHeight;
      cv.getContext('2d').drawImage(video, 0, 0);
      cv.toBlob(b => b && saveBlobToDisk(b, `snapshot_webcam_${Date.now()}.jpg`), 'image/jpeg', 0.9);
      return;
    }

    // MJPEG snapshot (drone / depth / local)
    let count = 0;
    const cameras = videoSource === 'drone' ? DRONE_CAMERAS : [{ id: 0, label: 'stream' }];
    cameras.forEach(cam => {
      const img = imgRefs.current[cam.id];
      if (!img || !String(img.src).includes('http')) return;
      const cv = document.createElement('canvas');
      cv.width = img.naturalWidth || WIDTH; cv.height = img.naturalHeight || HEIGHT;
      cv.getContext('2d', { alpha: false }).drawImage(img, 0, 0, cv.width, cv.height);
      cv.toBlob(b => b && saveBlobToDisk(b, `snapshot_${cam.label.replace(/\s+/g,'_')}_${Date.now()}.jpg`), 'image/jpeg', 0.9);
      count++;
    });
    if (!count) alert('Tidak ada stream aktif untuk di-snapshot.');
  };

  // ── 8. Recording ──────────────────────────────────────────────────────────
  const startDrawLoops = () => {
    const cameras = videoSource === 'drone' ? DRONE_CAMERAS : [{ id: 0, label: 'stream' }];
    cameras.forEach(cam => {
      const img = imgRefs.current[cam.id];
      if (!img || !String(img.src).includes('http')) return;
      if (!recordCanvasRefs.current[cam.id]) {
        const cv = document.createElement('canvas');
        cv.width = img.naturalWidth || WIDTH; cv.height = img.naturalHeight || HEIGHT;
        recordCanvasRefs.current[cam.id] = cv;
      }
      const cv = recordCanvasRefs.current[cam.id];
      cv.width = img.naturalWidth || WIDTH; cv.height = img.naturalHeight || HEIGHT;
      const ctx = cv.getContext('2d', { alpha: false });
      const draw = () => {
        recordLoopRefs.current[cam.id] = requestAnimationFrame(draw);
        if (img.complete) try { ctx.drawImage(img, 0, 0, cv.width, cv.height); } catch(e) {}
      };
      draw();
    });
  };

  const handleRecord = () => {
    if (isRecording) {
      const cameras = videoSource === 'drone' ? DRONE_CAMERAS : [{ id: 0 }];
      cameras.forEach(cam => {
        const r = mediaRecorderRefs.current[cam.id];
        if (r && r.state !== 'inactive') { try { r.requestData(); } catch(e) {} r.stop(); }
      });
      setIsRecording(false);
      isRecordingRef.current = false;
      clearInterval(timerRef.current);
      return;
    }

    // Webcam recording via getUserMedia stream
    if (videoSource === 'webcam') {
      if (!streamRef.current) { alert('Aktifkan webcam dahulu.'); return; }
      try {
        let mimeType = 'video/webm';
        if (MediaRecorder.isTypeSupported('video/mp4; codecs="avc1.42E01E"')) mimeType = 'video/mp4; codecs="avc1.42E01E"';
        const recorder = new MediaRecorder(streamRef.current, { mimeType, videoBitsPerSecond: 3000000 });
        recordedChunksRefs.current[0] = [];
        recorder.ondataavailable = e => { if (e.data?.size > 0) recordedChunksRefs.current[0].push(e.data); };
        recorder.onstop = () => {
          const blob = new Blob(recordedChunksRefs.current[0], { type: mimeType });
          if (blob.size > 1000) saveBlobToDisk(blob, `rec_webcam_${Date.now()}.${mimeType.includes('mp4') ? 'mp4' : 'webm'}`);
        };
        recorder.start(1000);
        mediaRecorderRefs.current[0] = recorder;
        setIsRecording(true);
        isRecordingRef.current = true;
        setRecordingDuration(0);
        timerRef.current = setInterval(() => setRecordingDuration(p => p + 1), 1000);
      } catch(e) { alert(`Recording error: ${e.message}`); }
      return;
    }

    // MJPEG recording (canvas capture)
    isRecordingRef.current = true;
    startDrawLoops();
    let startedAny = false;
    const cameras = videoSource === 'drone' ? DRONE_CAMERAS : [{ id: 0, label: 'stream' }];
    cameras.forEach(cam => {
      const cv = recordCanvasRefs.current[cam.id];
      if (!cv) return;
      try {
        let mimeType = 'video/webm';
        if (MediaRecorder.isTypeSupported('video/mp4; codecs="avc1.42E01E"')) mimeType = 'video/mp4; codecs="avc1.42E01E"';
        const recorder = new MediaRecorder(cv.captureStream(30), { mimeType, videoBitsPerSecond: 2500000 });
        recordedChunksRefs.current[cam.id] = [];
        recorder.ondataavailable = e => { if (e.data?.size > 0) recordedChunksRefs.current[cam.id].push(e.data); };
        recorder.onstop = () => {
          if (recordLoopRefs.current[cam.id]) { cancelAnimationFrame(recordLoopRefs.current[cam.id]); delete recordLoopRefs.current[cam.id]; }
          const blob = new Blob(recordedChunksRefs.current[cam.id] || [], { type: mimeType });
          if (blob.size > 1000) saveBlobToDisk(blob, `rec_${cam.label?.replace(/\s+/g,'_') ?? cam.id}_${Date.now()}.${mimeType.includes('mp4') ? 'mp4' : 'webm'}`);
        };
        recorder.start(1000);
        mediaRecorderRefs.current[cam.id] = recorder;
        startedAny = true;
      } catch(e) { console.error(e); }
    });

    if (startedAny) {
      setIsRecording(true);
      setRecordingDuration(0);
      timerRef.current = setInterval(() => setRecordingDuration(p => p + 1), 1000);
    } else {
      isRecordingRef.current = false;
      alert('Gagal merekam. Tidak ada stream aktif.');
    }
  };

  // ── 9. Misc controls ──────────────────────────────────────────────────────
  const handleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else containerRef.current?.requestFullscreen?.();
  };

  const handleRefresh = () => {
    Object.values(imgRefs.current).forEach(img => { if (img) img.src = ''; });
    setCameraEnabled(false);
    setWorkingCameras({});
    setTimeout(() => { setStreamKey(Date.now()); setCameraEnabled(true); }, 500);
  };

  const formatDuration = s => `${Math.floor(s/60).toString().padStart(2,'0')}:${(s%60).toString().padStart(2,'0')}`;

  // ── 10. URL builders ──────────────────────────────────────────────────────
  const getDroneStreamUrl = (camId, port) => {
    if (!cameraEnabled || !baseIP || !isConnected) return '';
    return `http://${baseIP}:${port}${STREAM_PATH}`;
  };

  const getDepthStreamUrl = () => {
    if (!cameraEnabled) return '';
    return `${PYTHON_SERVER}/depth_feed`;
  };

  const getLocalStreamUrl = () => {
    if (!cameraEnabled) return '';
    return `${PYTHON_SERVER}/video_feed?cv=${yoloEnabled ? '1' : '0'}&model=${yoloModel}&_t=${streamKey}`;
  };

  // ── 11. Render helpers ────────────────────────────────────────────────────
  const renderMjpegCell = (id, label, url) => {
    const isWorking = workingCameras[id] !== false;
    return (
      <div
        key={id}
        className={styles.videoCell}
        style={{ display: isWorking ? 'flex' : 'none' }}
      >
        <div className={styles.cellLabel}>{label}</div>
        {url ? (
          <img
            ref={el => imgRefs.current[id] = el}
            className={styles.videoElement}
            crossOrigin="Anonymous"
            src={`${url}&_t=${streamKey}`}
            alt={`Stream ${label}`}
            onError={() => setWorkingCameras(p => ({ ...p, [id]: false }))}
            onLoad={()  => setWorkingCameras(p => ({ ...p, [id]: true  }))}
          />
        ) : (
          <div className={styles.offlineCell}>STREAM OFFLINE</div>
        )}
        {isRecording && url && (
          <div className={styles.recordingIndicator}>
            <div className={styles.recDot}/> REC {formatDuration(recordingDuration)}
          </div>
        )}
      </div>
    );
  };

  // ── 12. Status text ───────────────────────────────────────────────────────
  const getStatusText = () => {
    if (!cameraEnabled) return { text: 'DISABLED', color: '#e74c3c' };
    if (videoSource === 'webcam')  return webcamActive ? { text: 'WEBCAM LIVE', color: '#2ecc71' } : { text: 'STARTING...', color: '#f39c12' };
    if (videoSource === 'depth')   return { text: 'DEPTH LIVE', color: '#3498db' };
    if (videoSource === 'drone')   return isConnected ? { text: 'DRONE LIVE', color: '#2ecc71' } : { text: 'DISCONNECTED', color: '#e74c3c' };
    if (videoSource === 'local')   return { text: 'LOCAL LIVE', color: '#2ecc71' };
    return { text: 'OFFLINE', color: '#e74c3c' };
  };

  const status = getStatusText();

  // ── 13. Can-enable check ──────────────────────────────────────────────────
  const canEnable = videoSource === 'drone' ? isConnected : true;

  // ── 14. Render ────────────────────────────────────────────────────────────
  return (
    <div ref={containerRef} className={`${styles.videoContainer} ${isFullscreen ? styles.fullscreen : ''}`}>

      {/* Hidden canvas for YOLO frame extraction */}
      <canvas ref={canvasRef} style={{ display: 'none' }} />

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div className={styles.videoHeader}>
        <div className={styles.headerLeft}>
          <span className={styles.videoTitle}>FPV FEED</span>
          {videoSource === 'webcam' && yoloEnabled && (
            <span className={styles.yoloBadge}>
              YOLO {yoloFps > 0 ? `${yoloFps} fps` : ''}
            </span>
          )}
          {videoSource === 'local' && yoloEnabled && (
            <span className={styles.yoloBadge}>YOLO SERVER</span>
          )}
        </div>
        <div className={styles.streamStatus}>
          <div className={styles.streamDot} style={{ background: status.color }} />
          <span>{status.text}</span>
        </div>
      </div>

      {/* ── Detections Bar (webcam YOLO) ─────────────────────────────────── */}
      {videoSource === 'webcam' && yoloEnabled && yoloDetections.length > 0 && (
        <div className={styles.detectionsBar}>
          {yoloDetections.slice(0, 8).map((d, i) => (
            <span key={i} className={styles.detectionTag}>
              {d.class} {(d.confidence * 100).toFixed(0)}%
            </span>
          ))}
        </div>
      )}

      {/* ── Video Area ───────────────────────────────────────────────────── */}
      <div className={styles.videoWrapper}>

        {/* WEBCAM mode */}
        {videoSource === 'webcam' && (
          <div className={styles.webcamContainer}>
            {/* Live webcam video */}
            <video
              ref={videoRef}
              className={styles.webcamVideo}
              autoPlay playsInline muted
              style={{ display: webcamActive ? 'block' : 'none' }}
            />
            {/* YOLO overlay image (on top of video) */}
            {yoloEnabled && yoloOverlaySrc && (
              <img
                className={styles.yoloOverlay}
                src={yoloOverlaySrc}
                alt="YOLO overlay"
              />
            )}
            {/* Placeholder when not active */}
            {!webcamActive && (
              <div className={styles.videoPlaceholder}>
                <div className={styles.noSignal}>
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={styles.noSignalIconSvg}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 10.5l4.72-4.72a.75.75 0 011.28.53v11.38a.75.75 0 01-1.28.53l-4.72-4.72M12 18.75H4.5a2.25 2.25 0 01-2.25-2.25V9m12.841 9.091L16.5 19.5m-1.409-1.409c.407-.407.659-.97.659-1.591v-9a2.25 2.25 0 00-2.25-2.25h-9c-.621 0-1.184.252-1.591.659m12.182 12.182L2.909 5.909M1.5 4.5l21 21" />
                  </svg>
                  <div className={styles.noSignalIcon}>
                    {webcamError || (cameraEnabled ? 'STARTING WEBCAM...' : 'WEBCAM DISABLED')}
                  </div>
                  <p>Klik ENABLE untuk mengaktifkan webcam browser</p>
                </div>
              </div>
            )}
            {/* REC indicator */}
            {isRecording && webcamActive && (
              <div className={styles.recordingIndicator}>
                <div className={styles.recDot}/> REC {formatDuration(recordingDuration)}
              </div>
            )}
          </div>
        )}

        {/* DEPTH mode */}
        {videoSource === 'depth' && (
          <div className={styles.videoGrid}>
            {renderMjpegCell(0, '🟦 Depth + Color', getDepthStreamUrl())}
          </div>
        )}

        {/* DRONE mode */}
        {videoSource === 'drone' && cameraEnabled && isConnected && baseIP && (
          <div className={styles.videoGrid}>
            {DRONE_CAMERAS.map(cam => renderMjpegCell(cam.id, cam.label, getDroneStreamUrl(cam.id, cam.port)))}
          </div>
        )}

        {/* LOCAL mode */}
        {videoSource === 'local' && (
          <div className={styles.videoGrid}>
            {renderMjpegCell(0, '🎥 Local Cam (Python)', getLocalStreamUrl())}
          </div>
        )}

        {/* Placeholder for drone/depth when disabled/disconnected */}
        {(videoSource === 'drone' && (!cameraEnabled || !isConnected || !baseIP)) && (
          <div className={styles.videoPlaceholder}>
            <div className={styles.noSignal}>
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={styles.noSignalIconSvg}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 10.5l4.72-4.72a.75.75 0 011.28.53v11.38a.75.75 0 01-1.28.53l-4.72-4.72M12 18.75H4.5a2.25 2.25 0 01-2.25-2.25V9m12.841 9.091L16.5 19.5m-1.409-1.409c.407-.407.659-.97.659-1.591v-9a2.25 2.25 0 00-2.25-2.25h-9c-.621 0-1.184.252-1.591.659m12.182 12.182L2.909 5.909M1.5 4.5l21 21" />
              </svg>
              <div className={styles.noSignalIcon}>
                {!isConnected ? 'DISCONNECTED' : !cameraEnabled ? 'CAMERA DISABLED' : 'NO SIGNAL'}
              </div>
              <p>{!isConnected ? 'Connect to drone first' : 'Enable camera to view stream'}</p>
            </div>
          </div>
        )}

      </div>

      {/* ── Controls ─────────────────────────────────────────────────────── */}
      <div className={styles.videoControls}>

        {/* Source selector */}
        <select
          className={styles.controlBtn}
          value={videoSource}
          onChange={e => handleSourceChange(e.target.value)}
          disabled={isRecording}
        >
          <option value="webcam">📷 WebCam (Browser)</option>
          <option value="depth">🟦 Depth Cam (RealSense)</option>
          <option value="drone">🚁 Drone (Jetson)</option>
          <option value="local">🖥️ Local (Python)</option>
        </select>

        {/* Webcam device selector */}
        {videoSource === 'webcam' && webcamDevices.length > 1 && (
          <select
            className={styles.controlBtn}
            value={selectedDeviceId}
            onChange={e => {
              setSelectedDeviceId(e.target.value);
              if (webcamActive) startWebcam(e.target.value);
            }}
            disabled={isRecording}
          >
            {webcamDevices.map(d => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || `Camera ${d.deviceId.slice(0, 6)}`}
              </option>
            ))}
          </select>
        )}

        {/* YOLO controls (webcam + local + depth) */}
        {videoSource !== 'drone' && (
          <>
            <select
              className={styles.controlBtn}
              value={yoloModel}
              onChange={e => setYoloModel(e.target.value)}
              disabled={isRecording}
            >
              <option value="best">Model: Trained (best)</option>
              <option value="yolo11n">Model: Base (yolo11n)</option>
              <option value="yolov8n">Model: YOLOv8n</option>
            </select>

            <button
              className={`${styles.controlBtn} ${yoloEnabled ? styles.yoloActive : ''}`}
              onClick={() => setYoloEnabled(v => !v)}
              disabled={isRecording || (videoSource === 'webcam' && !webcamActive)}
            >
              {yoloEnabled ? '🎯 YOLO: ON' : '🎯 YOLO: OFF'}
            </button>
          </>
        )}

        {/* Enable / Disable */}
        <button
          className={`${styles.controlBtn} ${cameraEnabled ? styles.enabledBtn : ''}`}
          onClick={handleToggleCamera}
          disabled={isRecording || !canEnable}
        >
          {cameraEnabled ? 'DISABLE' : 'ENABLE'}
        </button>

        {/* Refresh (MJPEG only) */}
        {videoSource !== 'webcam' && (
          <button
            className={styles.controlBtn}
            onClick={handleRefresh}
            disabled={!cameraEnabled || isRecording || (videoSource === 'drone' && !isConnected)}
          >
            REFRESH
          </button>
        )}

        {/* Record */}
        <button
          className={`${styles.controlBtn} ${isRecording ? styles.recording : ''}`}
          onClick={handleRecord}
          disabled={!cameraEnabled || (videoSource === 'drone' && !isConnected) || (videoSource === 'webcam' && !webcamActive)}
        >
          {isRecording ? `⏹ STOP` : '⏺ RECORD'}
        </button>

        {/* Snapshot */}
        <button
          className={styles.controlBtn}
          onClick={handleSnapshot}
          disabled={!cameraEnabled || (videoSource === 'drone' && !isConnected) || (videoSource === 'webcam' && !webcamActive)}
        >
          📸 SNAP
        </button>

        {/* Fullscreen */}
        <button className={styles.controlBtn} onClick={handleFullscreen}>
          {isFullscreen ? '⊡ MIN' : '⊞ FULL'}
        </button>
      </div>
    </div>
  );
};

export default VideoFeed;
