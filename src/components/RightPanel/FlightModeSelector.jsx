import React, { useState, useEffect } from 'react';
import { FLIGHT_MODES } from '../../utils/constants';
import ConfirmButton from '../UI/ConfirmButton';
import styles from './FlightModeSelector.module.css';
import { useTelemetry } from '../../hooks/useTelemetry';

const FlightModeSelector = ({ flightControl, isConnected }) => {
  const telemetry = useTelemetry();
  const [selectedMode, setSelectedMode] = useState('STABILIZE');
  const [pendingMode, setPendingMode] = useState('STABILIZE');
  const [loading, setLoading] = useState(false);
  
  // Sync the UI selected mode when the actual drone mode changes
  useEffect(() => {
    if (telemetry.flightMode && telemetry.flightMode !== 'UNKNOWN') {
      setSelectedMode(telemetry.flightMode);
    }
  }, [telemetry.flightMode]);

  // Sync pending when selected changes
  useEffect(() => {
    setPendingMode(selectedMode);
  }, [selectedMode]);

  const handleModeChange = async (mode) => {
    if (!isConnected || !flightControl) {
      alert('Not connected to drone');
      return;
    }

    setLoading(true);
    try {
      await flightControl.setMode(mode);
      setSelectedMode(mode);
      alert(`✓ Flight mode changed to ${mode}`);
    } catch (error) {
      alert(`✗ Failed to change mode: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.section}>
      <h3 className={styles.sectionTitle}>Flight Mode</h3>
      <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
        <select 
          className={styles.modeSelect}
          style={{ marginBottom: 0, flex: 1 }}
          value={pendingMode}
          onChange={(e) => setPendingMode(e.target.value)}
          disabled={!isConnected || loading}
        >
          {FLIGHT_MODES.map(mode => (
            <option key={mode} value={mode}>{mode}</option>
          ))}
        </select>
        
        {pendingMode !== selectedMode && (
          <ConfirmButton
            className={styles.quickBtn}
            style={{ padding: '0 16px', background: 'var(--accent-blue)', color: 'white', border: 'none', margin: 0, height: '44px' }}
            onConfirm={() => handleModeChange(pendingMode)}
            confirmText="SURE?"
            disabled={!isConnected || loading}
          >
            SET
          </ConfirmButton>
        )}
      </div>

      <div className={styles.quickModes}>
        {['LOITER', 'LAND', 'RTL'].map(mode => (
          <ConfirmButton 
            key={mode}
            className={`${styles.quickBtn} ${mode === 'RTL' ? styles.rtl : ''}`}
            onConfirm={() => handleModeChange(mode)}
            confirmText="SURE?"
            disabled={!isConnected || loading || telemetry.flightMode === mode}
          >
            {mode}
          </ConfirmButton>
        ))}
      </div>

      <div className={styles.emergencyContainer}>
        <ConfirmButton 
          className={styles.emergencyBtn}
          onConfirm={() => {
            // Disarm implicitly as the primary focus
            if (flightControl.setArmed) {
              flightControl.setArmed(false).catch(e => console.warn('Disarm failed:', e));
            }
          }}
          confirmText="SURE DISARM?"
          disabled={!isConnected || loading}
        >
          EMERGENCY STOP
        </ConfirmButton>
      </div>
    </div>
  );
};

export default FlightModeSelector;
