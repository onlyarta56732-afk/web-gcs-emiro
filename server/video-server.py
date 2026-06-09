"""
GCS-EMIRO Video Server (Flask)
Endpoints:
  GET  /video_feed?cv=0|1&model=best|yolo11n  -> Webcam MJPEG (+ YOLO optional)
  GET  /depth_feed                             -> RealSense depth colormap MJPEG
  POST /yolo_snap                              -> Single-frame YOLO inference (JSON body: base64 image)
  GET  /status                                 -> JSON status

Run:
  pip install flask flask-cors opencv-python ultralytics pyrealsense2
  python server/video-server.py
"""

import cv2
import threading
import time
import base64
import numpy as np
from flask import Flask, Response, request, jsonify
from flask_cors import CORS

# ─── Try importing YOLO ───────────────────────────────────────────────────────
try:
    from ultralytics import YOLO
    YOLO_AVAILABLE = True
    print("[VIDEO-SERVER] Ultralytics YOLO available.")
except ImportError:
    YOLO_AVAILABLE = False
    print("[VIDEO-SERVER] WARNING: ultralytics not installed. YOLO will be disabled.")

# ─── Try importing RealSense ──────────────────────────────────────────────────
try:
    import pyrealsense2 as rs
    RS_AVAILABLE = True
    print("[VIDEO-SERVER] pyrealsense2 available.")
except ImportError:
    RS_AVAILABLE = False
    print("[VIDEO-SERVER] WARNING: pyrealsense2 not installed. Depth feed will show placeholder.")

# ─── Flask App ────────────────────────────────────────────────────────────────
app = Flask(__name__)
CORS(app)  # Allow all origins for local dev

# ─── YOLO Model Cache ─────────────────────────────────────────────────────────
_model_cache = {}
_model_lock = threading.Lock()

def get_model(model_name: str):
    """Load and cache YOLO model by name."""
    if not YOLO_AVAILABLE:
        return None
    with _model_lock:
        if model_name not in _model_cache:
            try:
                # Try local weights file first, fallback to auto-download
                import os
                weights_dir = os.path.join(os.path.dirname(__file__), '..', 'weights')
                local_path = os.path.join(weights_dir, f"{model_name}.pt")
                if os.path.exists(local_path):
                    print(f"[YOLO] Loading local weights: {local_path}")
                    _model_cache[model_name] = YOLO(local_path)
                else:
                    print(f"[YOLO] Downloading model: {model_name}")
                    _model_cache[model_name] = YOLO(f"{model_name}.pt")
            except Exception as e:
                print(f"[YOLO] Failed to load model '{model_name}': {e}")
                _model_cache[model_name] = None
        return _model_cache[model_name]


def run_yolo(frame: np.ndarray, model_name: str) -> np.ndarray:
    """Run YOLO inference and draw bounding boxes on frame."""
    model = get_model(model_name)
    if model is None:
        return frame
    try:
        results = model(frame, verbose=False, conf=0.4)[0]
        annotated = results.plot()
        return annotated
    except Exception as e:
        print(f"[YOLO] Inference error: {e}")
        return frame


# ─── Webcam Stream ────────────────────────────────────────────────────────────
def gen_webcam_stream(cv_enabled: bool, model_name: str):
    """Generator: yield MJPEG frames from default webcam (index 0)."""
    cap = cv2.VideoCapture(0)
    if not cap.isOpened():
        # Yield a placeholder frame if no webcam
        placeholder = _make_placeholder(640, 360, "NO WEBCAM DETECTED")
        _, buf = cv2.imencode('.jpg', placeholder)
        yield (b'--frame\r\nContent-Type: image/jpeg\r\n\r\n' + buf.tobytes() + b'\r\n')
        return

    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
    cap.set(cv2.CAP_PROP_FPS, 30)

    try:
        while True:
            ret, frame = cap.read()
            if not ret:
                break

            if cv_enabled:
                frame = run_yolo(frame, model_name)

            _, buf = cv2.imencode('.jpg', frame, [cv2.IMWRITE_JPEG_QUALITY, 80])
            yield (b'--frame\r\nContent-Type: image/jpeg\r\n\r\n' + buf.tobytes() + b'\r\n')
            time.sleep(1 / 30)
    finally:
        cap.release()


# ─── Depth Camera Stream (RealSense) ──────────────────────────────────────────
def gen_depth_stream():
    """Generator: yield MJPEG frames from Intel RealSense depth camera."""
    if not RS_AVAILABLE:
        # Show placeholder if RealSense not available
        while True:
            placeholder = _make_placeholder(640, 480, "REALSENSE NOT DETECTED\npyrealsense2 not installed")
            _, buf = cv2.imencode('.jpg', placeholder)
            yield (b'--frame\r\nContent-Type: image/jpeg\r\n\r\n' + buf.tobytes() + b'\r\n')
            time.sleep(0.5)
        return

    pipeline = rs.pipeline()
    config = rs.config()
    config.enable_stream(rs.stream.depth, 640, 480, rs.format.z16, 30)
    config.enable_stream(rs.stream.color, 640, 480, rs.format.bgr8, 30)

    try:
        pipeline.start(config)
        colorizer = rs.colorizer()
        colorizer.set_option(rs.option.color_scheme, 2)  # Turbo colormap

        align = rs.align(rs.stream.color)

        while True:
            frames = pipeline.wait_for_frames(timeout_ms=5000)
            aligned = align.process(frames)

            depth_frame = aligned.get_depth_frame()
            color_frame = aligned.get_color_frame()

            if not depth_frame or not color_frame:
                continue

            # Colorize depth
            depth_colormap = np.asanyarray(colorizer.colorize(depth_frame).get_data())
            color_image = np.asanyarray(color_frame.get_data())

            # Side-by-side: Color + Depth
            combined = np.hstack((color_image, depth_colormap))

            # Add depth value overlay at center
            h, w = combined.shape[:2]
            center_depth = depth_frame.get_distance(
                depth_frame.width // 2,
                depth_frame.height // 2
            )
            cv2.putText(
                combined,
                f"Center: {center_depth:.2f}m",
                (10, 30),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.8, (0, 255, 255), 2
            )

            _, buf = cv2.imencode('.jpg', combined, [cv2.IMWRITE_JPEG_QUALITY, 80])
            yield (b'--frame\r\nContent-Type: image/jpeg\r\n\r\n' + buf.tobytes() + b'\r\n')

    except Exception as e:
        print(f"[DEPTH] RealSense error: {e}")
        while True:
            placeholder = _make_placeholder(640, 480, f"REALSENSE ERROR:\n{str(e)[:60]}")
            _, buf = cv2.imencode('.jpg', placeholder)
            yield (b'--frame\r\nContent-Type: image/jpeg\r\n\r\n' + buf.tobytes() + b'\r\n')
            time.sleep(1)
    finally:
        try:
            pipeline.stop()
        except Exception:
            pass


# ─── Helper: Placeholder Frame ────────────────────────────────────────────────
def _make_placeholder(w: int, h: int, text: str) -> np.ndarray:
    img = np.zeros((h, w, 3), dtype=np.uint8)
    img[:] = (20, 20, 30)
    for i, line in enumerate(text.split('\n')):
        cv2.putText(
            img, line,
            (20, 60 + i * 40),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.7, (0, 200, 255), 2
        )
    return img


# ─── Flask Routes ─────────────────────────────────────────────────────────────

@app.route('/video_feed')
def video_feed():
    """Webcam MJPEG stream with optional YOLO overlay."""
    cv_enabled = request.args.get('cv', '0') == '1'
    model_name = request.args.get('model', 'best')

    return Response(
        gen_webcam_stream(cv_enabled, model_name),
        mimetype='multipart/x-mixed-replace; boundary=frame'
    )


@app.route('/depth_feed')
def depth_feed():
    """RealSense depth + color MJPEG stream."""
    return Response(
        gen_depth_stream(),
        mimetype='multipart/x-mixed-replace; boundary=frame'
    )


@app.route('/yolo_snap', methods=['POST'])
def yolo_snap():
    """
    Single-frame YOLO inference.
    Body (JSON): { "image": "<base64 jpg>", "model": "best" }
    Returns: { "image": "<base64 annotated jpg>", "detections": [...] }
    """
    data = request.get_json(silent=True) or {}
    model_name = data.get('model', 'best')
    b64 = data.get('image', '')

    if not b64:
        return jsonify({"error": "No image provided"}), 400

    try:
        # Decode base64 → numpy frame
        img_bytes = base64.b64decode(b64.split(',')[-1])  # strip "data:image/jpeg;base64,"
        nparr = np.frombuffer(img_bytes, np.uint8)
        frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

        if frame is None:
            return jsonify({"error": "Failed to decode image"}), 400

        # Run YOLO
        annotated = run_yolo(frame, model_name)

        # Encode back to base64
        _, buf = cv2.imencode('.jpg', annotated, [cv2.IMWRITE_JPEG_QUALITY, 85])
        result_b64 = base64.b64encode(buf.tobytes()).decode('utf-8')

        # Extract detection info
        detections = []
        if YOLO_AVAILABLE:
            model = get_model(model_name)
            if model:
                results = model(frame, verbose=False, conf=0.4)[0]
                for box in results.boxes:
                    detections.append({
                        "class": results.names[int(box.cls[0])],
                        "confidence": float(box.conf[0]),
                        "bbox": box.xyxy[0].tolist()
                    })

        return jsonify({
            "image": f"data:image/jpeg;base64,{result_b64}",
            "detections": detections
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route('/status')
def status():
    """Return server status."""
    return jsonify({
        "status": "ok",
        "yolo_available": YOLO_AVAILABLE,
        "realsense_available": RS_AVAILABLE,
        "models_loaded": list(_model_cache.keys())
    })


# ─── Run ──────────────────────────────────────────────────────────────────────
if __name__ == '__main__':
    print("[VIDEO-SERVER] Starting on http://localhost:5000")
    print(f"[VIDEO-SERVER] YOLO: {'✓' if YOLO_AVAILABLE else '✗ (pip install ultralytics)'}")
    print(f"[VIDEO-SERVER] RealSense: {'✓' if RS_AVAILABLE else '✗ (pip install pyrealsense2)'}")
    app.run(host='0.0.0.0', port=5000, threaded=True, debug=False)
