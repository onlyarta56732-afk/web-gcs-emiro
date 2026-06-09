import React, { useState } from 'react';
import { useRos } from '../../context/RosContext';
import { useTelemetry } from '../../hooks/useTelemetry';
import { FlightControlService } from '../../services/flightControlService';
import FlightModeSelector from './FlightModeSelector';
import ArmControl from './ArmControl';
import styles from './ControlPanel.module.css';
import ServoControl from './ServoControl';

const ControlPanel = () => {
  const { ros, isConnected } = useRos();
  const telemetry = useTelemetry();
  const [flightControl, setFlightControl] = useState(null);

  React.useEffect(() => {
    if (ros && isConnected) {
      setFlightControl(new FlightControlService(ros));
    }
  }, [ros, isConnected]);



  return (
    <div className={styles.controlPanel}>
      <h2 className={styles. title}>FLIGHT CONTROL</h2>

      {/* STICKY TOP CONTROLS - Ultra Compact */}
      <div className={styles.stickyControls}>
        <ArmControl flightControl={flightControl} isConnected={isConnected} />
        
        
      </div>

      {/* SCROLLABLE CONTROLS */}
      <div className={styles.scrollableControls}>
        <FlightModeSelector flightControl={flightControl} isConnected={isConnected} />
        <ServoControl flightControl={flightControl} isConnected={isConnected} />
      </div>
    </div>
  );
};

export default ControlPanel;