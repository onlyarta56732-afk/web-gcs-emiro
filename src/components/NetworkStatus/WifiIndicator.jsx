import React, { useState, useEffect } from 'react';
import ROSLIB from 'roslib';
import { useRos } from '../../context/RosContext';
import styles from './WifiIndicator.module.css';

const WifiIcon = ({ level, className }) => {
    const activeColor = "currentColor";
    const inactiveColor = "rgba(255, 255, 255, 0.15)";
    return (
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={className} style={{ margin: '0 4px' }}>
            <path d="M2 8.82a15 15 0 0 1 20 0" stroke={level >= 4 ? activeColor : inactiveColor} />
            <path d="M5 12.86a10 10 0 0 1 14 0" stroke={level >= 3 ? activeColor : inactiveColor} />
            <path d="M8.5 16.43a5 5 0 0 1 7 0" stroke={level >= 2 ? activeColor : inactiveColor} />
            <path d="M12 20.05h.01" stroke={level >= 1 ? activeColor : inactiveColor} strokeWidth="3.5" />
            {level === 0 && <line x1="3" y1="3" x2="21" y2="21" stroke={activeColor} strokeWidth="2.5" />}
        </svg>
    );
};

const WifiIndicator = () => {
    const { ros, isConnected } = useRos();
    const [droneWifi, setDroneWifi] = useState({ ssid: '-', quality: 0 });
    const [gcsWifi, setGcsWifi] = useState({ ssid: '-', quality: 0 });

    useEffect(() => {
        let wifiListener = null;

        if (ros && isConnected) {
            wifiListener = new ROSLIB.Topic({
                 ros: ros,
                 name: '/drone/wifi_status',
                 messageType: 'std_msgs/String'
            });

            wifiListener.subscribe((message) => {
                try {
                    const data = JSON.parse(message.data);
                    setDroneWifi(data);
                } catch (e) {
                    console.error("Error parsing drone wifi data", e);
                }
            });
        } else {
            setDroneWifi({ ssid: '-', quality: 0 });
        }
        
        return () => {
             if (wifiListener) {
                 wifiListener.unsubscribe();
             }
        };
    }, [ros, isConnected]);

    useEffect(() => {
        // Since nodeIntegration is false is disabled (true in your electron-main), we can require electron directly.
        // It's checked safely in case running in brower.
        if (window.require && window.process && window.process.type) {
            try {
                const { ipcRenderer } = window.require('electron');
                const handleWifiStatus = (event, data) => {
                    setGcsWifi(data);
                };
                ipcRenderer.on('wifi-status', handleWifiStatus);
                
                return () => {
                    ipcRenderer.removeListener('wifi-status', handleWifiStatus);
                };
            } catch (err) {
                console.warn("Electron IPC not available (probably browser mode):", err);
            }
        }
    }, []);

    const getWifiIconLevel = (quality) => {
        if (quality > 75) return 4;
        if (quality > 50) return 3;
        if (quality > 25) return 2;
        if (quality > 5) return 1;
        return 0;
    };

    const gcsLevel = getWifiIconLevel(gcsWifi.quality);
    const droneLevel = getWifiIconLevel(droneWifi.quality);

    return (
        <div className={styles.wifiContainer}>
            <div className={styles.wifiItem} title={`GCS Wi-Fi: ${gcsWifi.ssid} (${gcsWifi.quality}%)`}>
                <span className={styles.label}>GCS</span>
                <WifiIcon level={gcsLevel} className={`${styles['level' + gcsLevel]} ${gcsLevel === 0 ? styles.disconnected : ''}`} />
                <span className={styles.quality}>{gcsWifi.quality}%</span>
            </div>
            
            <div className={styles.wifiItem} title={`Drone Wi-Fi: ${droneWifi.ssid} (${droneWifi.quality}%)`}>
                <span className={styles.label}>DRN</span>
                <WifiIcon level={droneLevel} className={`${styles['level' + droneLevel]} ${droneLevel === 0 ? styles.disconnected : ''}`} />
                <span className={styles.quality}>{droneWifi.quality}%</span>
            </div>
        </div>
    );
};

export default WifiIndicator;
