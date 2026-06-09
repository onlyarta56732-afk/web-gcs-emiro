import { useEffect, useState, useCallback } from 'react';
import { MapContainer, Marker, Popup, useMap, Polyline } from 'react-leaflet';
import { useTelemetry } from '../../hooks/useTelemetry';
import useMissionWaypoints from '../../hooks/useMissionWaypoints';
import { useRos } from '../../context/RosContext'; 
import AutoCacheTileLayer from './AutoCacheTileLayer';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import styles from './MapView.module.css';

// --- KONFIGURASI LAYER MAP ---
const MAP_LAYERS = {
  standard: {
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; OpenStreetMap'
  },
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: 'Tiles &copy; Esri'
  }
};

// Custom Markers
const droneIcon = new L.DivIcon({
  html: `<div style="
    width: 24px; height: 24px; background: #3498db; 
    border: 3px solid white; border-radius: 50%; 
    box-shadow: 0 0 12px rgba(52, 152, 219, 0.8), 0 2px 6px rgba(0, 0, 0, 0.3);
  "></div>`,
  className: '', iconSize: [24, 24], iconAnchor: [12, 12],
});

const homeIcon = new L.DivIcon({
  html: `<div style="
    width: 20px; height: 20px; background: #2ecc71; 
    border: 3px solid white; border-radius: 3px; 
    box-shadow: 0 0 12px rgba(46, 204, 113, 0.8), 0 2px 6px rgba(0, 0, 0, 0.3);
  "></div>`,
  className: '', iconSize: [20, 20], iconAnchor: [10, 20],
});

const gcsIcon = new L.DivIcon({
  html: `<div style="
    width: 20px; height: 20px; background: #9b59b6; 
    border: 3px solid white; border-radius: 50%; 
    box-shadow: 0 0 12px rgba(155, 89, 182, 0.8), 0 2px 6px rgba(0, 0, 0, 0.3);
  "></div>`,
  className: '', iconSize: [20, 20], iconAnchor: [10, 10],
});

// Helper Components
const MapUpdater = ({ center, zoom }) => {
  const map = useMap();
  useEffect(() => {
    if (center && center[0] !== 0 && center[1] !== 0) {
      map.setView(center, zoom, { animate: true, duration: 0.5 });
    }
  }, [center, zoom, map]);
  return null;
};


const MapContextMenu = ({ onSetGcsHome, onSetDroneHome }) => {
  const map = useMap();
  const [contextMenu, setContextMenu] = useState(null);

  useEffect(() => {
    if (!map) return;

    const handleContextMenu = (e) => {
      setContextMenu({
        x: e.originalEvent.clientX,
        y: e.originalEvent.clientY,
        latlng: e.latlng
      });
    };

    const handleClick = () => {
      setContextMenu(null);
    };

    map.on('contextmenu', handleContextMenu);
    map.on('click', handleClick);
    map.on('movestart', handleClick);

    return () => {
      map.off('contextmenu', handleContextMenu);
      map.off('click', handleClick);
      map.off('movestart', handleClick);
    };
  }, [map]);

  if (!contextMenu) return null;

  return (
    <div style={{
      position: 'fixed',
      top: contextMenu.y,
      left: contextMenu.x,
      backgroundColor: 'var(--bg-app)', 
      color: 'var(--text-primary)',
      border: '1px solid var(--border-color)',
      borderRadius: '6px',
      padding: '4px 0',
      zIndex: 9999,
      boxShadow: '0 4px 12px rgba(0,0,0,0.5)'
    }}>
      <div 
        style={{ padding: '8px 16px', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold', color: 'var(--text-primary)', borderBottom: '1px solid var(--border-color)' }}
        onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--bg-input)'}
        onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
        onClick={(e) => { e.stopPropagation(); onSetGcsHome(contextMenu.latlng); setContextMenu(null); }}
      >
        Set GCS Home
      </div>
      <div 
        style={{ padding: '8px 16px', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold', color: 'var(--text-primary)' }}
        onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--bg-input)'}
        onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
        onClick={(e) => { e.stopPropagation(); onSetDroneHome(contextMenu.latlng); setContextMenu(null); }}
      >
        Set Drone Home
      </div>
    </div>
  );
};

const MapBoundsCapture = ({ onMapReady }) => {
  const map = useMap();
  useEffect(() => { if (map) onMapReady(map); }, [map, onMapReady]);
  return null;
};

const MapView = () => {
  const telemetry = useTelemetry();
  const { waypoints } = useMissionWaypoints();
  const { isConnected } = useRos();
  
  const [homePosition, setHomePosition] = useState(null);
  const [gcsPosition, setGcsPosition] = useState(null);
  const [followDrone, setFollowDrone] = useState(true);
  const [mapInstance, setMapInstance] = useState(null);
  const [mapType, setMapType] = useState('standard'); 

  const toggleMapType = () => {
    setMapType(prev => prev === 'standard' ? 'satellite' : 'standard');
  };

  // Get GCS Location
  useEffect(() => {
    const fallbackToIP = async () => {
      try {
        const response = await fetch('https://ipapi.co/json/');
        const data = await response.json();
        if (data && data.latitude && data.longitude) {
          setGcsPosition([data.latitude, data.longitude]);
        }
      } catch (err) {
        console.warn("IP Geolocation fallback failed:", err);
      }
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setGcsPosition([position.coords.latitude, position.coords.longitude]);
        },
        (error) => {
          console.warn("GCS GPS location error: ", error.message);
          fallbackToIP(); // Fallback in Linux if no permissions/failed
        },
        { enableHighAccuracy: true, timeout: 5000 }
      );
    } else {
      fallbackToIP();
    }
  }, []);

  // Set Home Logic
  useEffect(() => {
    if (telemetry.hasGPS && telemetry.latitude !== 0 && !homePosition) {
      setHomePosition([telemetry.latitude, telemetry.longitude]);
    }
  }, [telemetry.hasGPS, telemetry.latitude, telemetry.longitude, homePosition]);

  // Map Move Listener
  useEffect(() => {
    if (mapInstance) {
      const handleDragStart = () => {
        if (followDrone) setFollowDrone(false);
      };

      mapInstance.on('dragstart', handleDragStart);

      return () => {
        mapInstance.off('dragstart', handleDragStart);
      };
    }
  }, [mapInstance, followDrone]);

  // --- CONTROL FUNCTIONS (Zoom & Recenter) ---
  const handleZoomIn = (e) => {
    e.stopPropagation();
    if (mapInstance) mapInstance.zoomIn();
  };

  const handleZoomOut = (e) => {
    e.stopPropagation();
    if (mapInstance) mapInstance.zoomOut();
  };

  const handleRecenter = (e) => {
    e.stopPropagation();
    if (dronePosition) {
      setFollowDrone(true);
      mapInstance.setView(dronePosition, 18, { animate: true });
    } else if (homePosition) {
      mapInstance.setView(homePosition, 18, { animate: true });
    } else if (gcsPosition) {
      mapInstance.setView(gcsPosition, 18, { animate: true });
    }
  };

  const dronePosition = (telemetry.hasGPS && telemetry.latitude !== 0) 
    ? [telemetry.latitude, telemetry.longitude] : null;
  
  const defaultCenter = gcsPosition || [-6.9175, 107.6191]; 

  const getHeaderStatus = () => {
    if (!isConnected) return { text: 'OFFLINE', class: styles.dotOffline };
    if (!dronePosition) return { text: 'WAITING GPS', class: styles.dotWarning };
    return { text: 'LIVE TRACKING', class: styles.dotActive };
  };
  const headerStatus = getHeaderStatus();

  return (
    <div className={styles.mapPanelContainer}>
      
      <div className={styles.mapHeader}>
        <div className={styles.mapTitle}>MISSION MAP</div>
        <div className={styles.headerStatus}>
          <div className={styles.hdopBadge}>
            GPS: <span className={`${styles.hdopValue} ${telemetry.gpsStatus === 'GPS_3D' ? styles.gpsActive : styles.gpsInactive}`}>
              {telemetry.gpsStatus === 'GPS_3D' ? '3D FIX' : 'NO FIX'}
            </span>
          </div>
          <div className={styles.hdopBadge}>
            SATS: <span className={styles.hdopValue}>{telemetry.satellites}</span>
          </div>
          <div className={styles.hdopBadge}>
            HDOP: <span className={styles.hdopValue}>{telemetry?.hdop || '0.0'}</span>
          </div>
          <div className={`${styles.statusDot} ${headerStatus.class}`}></div>
          <span>{headerStatus.text}</span>
        </div>
      </div>

      <div className={styles.mapContentWrapper}>
        
        <div className={styles.mapLegend}>
          <div className={styles.legendItem}>
            <div className={styles.legendColor} style={{ background: '#3498db', borderRadius: '50%', border: '2px solid white' }}></div>
            <span>Drone</span>
          </div>
          <div className={styles.legendItem}>
            <div className={styles.legendColor} style={{ background: '#2ecc71', borderRadius: '3px', border: '2px solid white' }}></div>
            <span>Drone Home</span>
          </div>
          <div className={styles.legendItem}>
            <div className={styles.legendColor} style={{ background: '#9b59b6', borderRadius: '50%', border: '2px solid white' }}></div>
            <span>GCS Home</span>
          </div>
          <div className={styles.legendItem}>
            <div className={styles.legendColor} style={{ background: '#e67e22', borderRadius: '50%', border: '2px solid white' }}></div>
            <span>Waypoint</span>
          </div>
        </div>

        {/* Tombol Kontrol Atas */}
        <div className={styles.mapControls}>
          <button className={`${styles.controlBtn} ${mapType === 'satellite' ? styles.active : ''}`} onClick={toggleMapType}>
            {mapType === 'standard' ? 'SAT VIEW' : 'MAP VIEW'}
          </button>
          <button className={`${styles.controlBtn} ${followDrone ? styles.active : ''}`} onClick={() => setFollowDrone(!followDrone)}>
            {followDrone ? 'LOCKED' : 'FREE'}
          </button>
          
        </div>

        {/* --- GOOGLE MAPS STYLE CONTROLS --- */}
        <div className={styles.bottomRightControls}>
          <button 
            className={`${styles.floatBtn} ${styles.recenterBtn} ${followDrone ? styles.activeRecenter : ''}`} 
            onClick={handleRecenter}
            title="Recenter Map"
          >
            <div className={styles.iconTarget}></div>
          </button>

          <div className={styles.controlGroup}>
            <button className={styles.floatBtn} onClick={handleZoomIn} title="Zoom In">+</button>
            <div className={styles.zoomDivider}></div>
            <button className={styles.floatBtn} onClick={handleZoomOut} title="Zoom Out">-</button>
          </div>
        </div>

        <MapContainer
          center={defaultCenter}
          zoom={18}
          style={{ height: '100%', width: '100%' }}
          zoomControl={false}
          scrollWheelZoom={true}
        >
          <AutoCacheTileLayer
             attribution={MAP_LAYERS[mapType].attribution}
             url={MAP_LAYERS[mapType].url}
             mapType={mapType}
             maxZoom={22}
          />
          
          <MapBoundsCapture onMapReady={setMapInstance} />
          <MapContextMenu 
            onSetGcsHome={(ll) => setGcsPosition([ll.lat, ll.lng])} 
            onSetDroneHome={(ll) => setHomePosition([ll.lat, ll.lng])} 
          />
          {followDrone && dronePosition && <MapUpdater center={dronePosition} zoom={18} />}
          
          {dronePosition && (
            <Marker position={dronePosition} icon={droneIcon}>
              <Popup className={styles.customPopup}>
                <div className={styles.popupContent}>
                  <div className={styles.popupHeader}>DRONE POSITION</div>
                  <div className={styles.popupRow}><span className={styles.popupLabel}>Lat:</span><span className={styles.popupValue}>{telemetry.latitude.toFixed(6)}</span></div>
                  <div className={styles.popupRow}><span className={styles.popupLabel}>Lng:</span><span className={styles.popupValue}>{telemetry.longitude.toFixed(6)}</span></div>
                </div>
              </Popup>
            </Marker>
          )}
          
          
          {waypoints && waypoints.length > 0 && (
            <Polyline 
              positions={waypoints.map(wp => [wp.lat, wp.lon])} 
              color="#f39c12" 
              weight={3} 
              dashArray="5, 5" 
            />
          )}

          {waypoints && waypoints.map((wp, i) => (
            <Marker 
              key={i} 
              position={[wp.lat, wp.lon]} 
              icon={new L.DivIcon({
                html: `<div style="
                  width: 16px; height: 16px; background: #e67e22; 
                  border: 2px solid white; border-radius: 50%; 
                  display: flex; align-items: center; justify-content: center;
                  font-size: 9px; font-weight: bold; color: white;
                  box-shadow: 0 0 8px rgba(230, 126, 34, 0.8), 0 2px 4px rgba(0, 0, 0, 0.3);
                ">${i + 1}</div>`,
                className: '', iconSize: [16, 16], iconAnchor: [8, 8],
              })}
            >
              <Popup className={styles.customPopup}>
                <div className={styles.popupContent}>
                  <div className={styles.popupHeader}>WAYPOINT {i + 1}</div>
                  <div className={styles.popupRow}><span className={styles.popupLabel}>Alt:</span><span className={styles.popupValue}>{(typeof wp.alt === 'number' ? wp.alt : (parseFloat(wp.alt) || 0)).toFixed(1)} m</span></div>
                  <div className={styles.popupRow}><span className={styles.popupLabel}>CMD:</span><span className={styles.popupValue}>{wp.action}</span></div>
                </div>
              </Popup>
            </Marker>
          ))}

          {homePosition && <Marker position={homePosition} icon={homeIcon} />}
          {gcsPosition && <Marker position={gcsPosition} icon={gcsIcon} />}
        </MapContainer>
      </div>

    </div>
  );
};

export default MapView;
