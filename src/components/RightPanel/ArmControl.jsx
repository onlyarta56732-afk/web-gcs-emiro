import React, { useState } from 'react';
import { useTelemetry } from '../../hooks/useTelemetry';
import ConfirmButton from '../UI/ConfirmButton';
import styles from './ArmControl.module.css';

const ArmControl = ({ flightControl, isConnected }) => {
  const telemetry = useTelemetry();
  const [loading, setLoading] = useState(false);

  const handleArm = async () => {
    if (!isConnected || !flightControl) {
      alert('Not connected to drone');
      return;
    }

    setLoading(true);
    try {
      await flightControl.setArmed(!telemetry.armed);
      alert(`Drone ${!telemetry.armed ? 'armed' : 'disarmed'} successfully`);
    } catch (error) {
      alert(`Failed to ${!telemetry.armed ? 'arm' : 'disarm'}: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.section}>
      <h3 className={styles.sectionTitle}>Arm Control</h3>
      <div className={styles.armStatus}>
        <span>Status:</span>
        <span className={telemetry.armed ? styles.armed : styles.disarmed}>
          {telemetry.armed ? 'ARMED' : 'DISARMED'}
        </span>
      </div>
      <ConfirmButton 
        className={`${styles.armBtn} ${telemetry.armed ? styles.disarmBtn : styles.armingBtn}`}
        onConfirm={handleArm}
        confirmText={telemetry.armed ? 'SURE TO DISARM?' : 'SURE TO ARM?'}
        disabled={!isConnected || loading}
      >
        {loading ? 'Processing...' : (telemetry.armed ? 'DISARM' : 'ARM')}
      </ConfirmButton>
    </div>
  );
};

export default ArmControl;