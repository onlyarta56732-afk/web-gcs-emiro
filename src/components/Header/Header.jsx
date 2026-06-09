import React, { useState, useEffect } from 'react';
import { useRos } from '../../context/RosContext';
import { useTelemetry } from '../../hooks/useTelemetry';
import ConfirmButton from '../UI/ConfirmButton';
import styles from './Header.module.css';
import SettingsSidebar from './SettingsSidebar';
import ThemeToggle from './ThemeToggle';
import WifiIndicator from '../NetworkStatus/WifiIndicator';

// 1. IMPORT LOGO
import logoGCSEMIRO from '../../assets/logo.png'; 

const IP_STORAGE_KEY = "gcs_saved_ips";

const Header = ({ 
  showTelemetry, setShowTelemetry,
  showVideo, setShowVideo,
  showMap, setShowMap,
  showControl, setShowControl,
  showTerminal, setShowTerminal,
  onLogout
}) => {
  const { isConnected, isConnecting, connect, disconnect, connectionUrl, connectionIP, rosUrl } = useRos();
  const telemetry = useTelemetry();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [savedIps, setSavedIps] = useState([]);
  
  // Clock State
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(IP_STORAGE_KEY);
      if (stored) {
        setSavedIps(JSON.parse(stored));
      }
    } catch {
      setSavedIps([]);
    }
  }, []);

  const getConnectedIp = () => {
    if (connectionIP && typeof connectionIP === 'string' && connectionIP. trim() !== '') {
      return connectionIP;
    }
    if (connectionUrl) {
      const match = connectionUrl.match(/:\/\/([\d.]+):\d+/);
      if (match && match[1]) return match[1];
    }
    if (rosUrl) {
      const m1 = rosUrl.match(/ws:\/\/([^: ]+):/);
      if (m1 && m1[1]) return m1[1];
      const m2 = rosUrl.match(/(\d+\.\d+\.\d+\.\d+)/);
      if (m2 && m2[1]) return m2[1];
    }
    return 'N/A';
  };

  const handleDisconnect = () => {
    disconnect();
    console.log('Disconnected from ROS');
  };

  const handleLogout = () => {
    if (onLogout) {
      onLogout();
    }
  };

  const ipDisplay = isConnected ? getConnectedIp() : 'N/A';

  return (
    <>
      <header className={styles.header}>
        <div className={styles.logo}>
          {/* 2. TAMPILKAN LOGO */}
          <img src={logoGCSEMIRO} alt="GCS-EMIRO Logo" className={styles.logoImage} />
          <h1 className={styles.title}>GCS-EMIRO</h1>
        </div>

        <div className={styles.centerClockPanel}>
          <div className={styles.clockWidget}>
            <div className={styles.clockDisplay} style={{ padding: '4px 16px', fontSize: '18px', fontWeight: 'bold', fontFamily: 'monospace' }}>
              <span>
                {currentTime.toLocaleTimeString('en-GB', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            </div>
          </div>
        </div>

        <div className={styles.connectionPanel}>
          <WifiIndicator />
          <ThemeToggle />
          
          <div className={styles.statusIndicator}>
            <span className={`${styles.statusDot} ${isConnected ? styles.connected : styles. disconnected}`} />
            <span className={styles.statusText}>
              {isConnecting ? 'Connecting...' :  (isConnected ? 'Connected' : 'Disconnected')}
            </span>
          </div>

          <button
            className={styles.menuBtn}
            onClick={() => setSidebarOpen(true)}
            title="Settings & Controls"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                 strokeLinecap="round" strokeLinejoin="round">
              <line x1="3" y1="6" x2="21" y2="6"></line>
              <line x1="3" y1="12" x2="21" y2="12"></line>
              <line x1="3" y1="18" x2="21" y2="18"></line>
            </svg>
          </button>
        </div>
      </header>

      {sidebarOpen && (
        <SettingsSidebar 
          onClose={() => setSidebarOpen(false)}
          savedIps={savedIps}
          setSavedIps={setSavedIps}
          connect={connect}
          isConnected={isConnected}
          isConnecting={isConnecting}
          handleDisconnect={handleDisconnect}
          handleLogout={handleLogout}
          ipDisplay={ipDisplay}
          telemetry={telemetry}
          showTelemetry={showTelemetry}
          setShowTelemetry={setShowTelemetry}
          showVideo={showVideo}
          setShowVideo={setShowVideo}
          showMap={showMap}
          setShowMap={setShowMap}
          showControl={showControl}
          setShowControl={setShowControl}
          showTerminal={showTerminal}
          setShowTerminal={setShowTerminal}
        />
      )}
    </>
  );
};

export default Header;