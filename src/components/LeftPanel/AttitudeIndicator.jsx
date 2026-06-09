import React from 'react';
import styles from './AttitudeIndicator.module.css';

const AttitudeIndicator = ({ roll, pitch }) => {
  // 1 pitch degree = 2px on screen, since horizon is large
  const pitchOffset = pitch * 2;

  // Generate pitch ladder (-90 to +90 step 10)
  const pitchLines = [];
  for (let i = -90; i <= 90; i += 10) {
    if (i === 0) continue;
    pitchLines.push(i);
  }

  // Generate roll markings
  const rollMarkings = [-60, -50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50, 60];

  return (
    <div className={styles.container}>
      <div className={styles.indicator}>
        
        <div 
          className={styles.horizon}
          style={{
            transform: `rotate(${-roll}deg) translateY(${pitchOffset}px)`
          }}
        >
          <div className={styles.sky}></div>
          <div className={styles.ground}></div>
          
          <div className={styles.pitchLadder}>
            {pitchLines.map((deg) => (
              <div 
                key={deg} 
                className={styles.pitchLadderLine} 
                style={{ top: `calc(50% - ${deg * 2}px)` }}
              >
                <span>{Math.abs(deg)}&deg;</span>
                <div className={deg > 0 ? styles.positivePitch : styles.negativePitch}></div>
                <span>{Math.abs(deg)}&deg;</span>
              </div>
            ))}
          </div>
        </div>

        <div className={styles.overlay}>
          <div className={styles.rollArc}>
            {rollMarkings.map((rdeg) => (
              <div 
                key={rdeg} 
                className={styles.rollMarking} 
                style={{ transform: `rotate(${rdeg}deg)` }}
              >
                <div className={rdeg === 0 ? styles.rollTickZero : styles.rollTick}></div>
                {(Math.abs(rdeg) === 30 || Math.abs(rdeg) === 60 || rdeg === 0) && (
                  <div className={styles.rollText}>{rdeg !== 0 ? Math.abs(rdeg) : 0}</div>
                )}
              </div>
            ))}
            <div 
              className={styles.rollPointer} 
              style={{ transform: `rotate(${-roll}deg)` }}
            >
              <div className={styles.rollPointerTriangle}></div>
            </div>
          </div>

          <div className={styles.centerMark}>
            <div className={styles.leftWing}></div>
            <div className={styles.centerDot}></div>
            <div className={styles.rightWing}></div>
          </div>
        </div>
      </div>
      
      <div className={styles.readout}>
        <div>R: {roll.toFixed(1)}&deg;</div>
        <div>P: {pitch.toFixed(1)}&deg;</div>
      </div>
    </div>
  );
};

export default AttitudeIndicator;
