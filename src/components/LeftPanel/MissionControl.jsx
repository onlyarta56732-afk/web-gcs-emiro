import React, { useState, useEffect } from 'react';
import ConfirmButton from '../UI/ConfirmButton';
import styles from './MissionControl.module.css';

const MissionControl = ({ flightControl, isConnected }) => {
  const [missions, setMissions] = useState(() => {
    try {
      const saved = localStorage.getItem('gcs_missions');
      return saved ? JSON.parse(saved) : [
        { id: 1, name: 'Misi Manuver 1', cmd: 'rosrun emiro12 manuver1' }
      ];
    } catch (e) {
      return [{ id: 1, name: 'Misi Manuver 1', cmd: 'rosrun emiro12 manuver1' }];
    }
  });

  const [isEditing, setIsEditing] = useState(false);
  const [runningId, setRunningId] = useState(null);

  useEffect(() => {
    localStorage.setItem('gcs_missions', JSON.stringify(missions));
  }, [missions]);

  const handleAdd = () => {
    setMissions([...missions, { id: Date.now(), name: 'Misi Baru', cmd: 'rosrun ...' }]);
  };

  const handleUpdate = (id, field, value) => {
    setMissions(missions.map(x => x.id === id ? { ...x, [field]: value } : x));
  };

  const handleDelete = (id) => {
    if (window.confirm('Hapus misi ini permanen?')) {
      if (runningId === id) setRunningId(null);
      setMissions(missions.filter(x => x.id !== id));
    }
  };

  const handleRun = (m) => {
    if (!isConnected) {
      alert("WARNING: Tidak terkoneksi dengan Jetson!");
      return;
    }
    
    // Paksa terminal untuk terbuka agar user bisa melihat output script
    window.dispatchEvent(new CustomEvent('open-terminal'));

    // Kirim event khusus run-mission agar ditangkap oleh BottomTerminal
    // untuk auto-tambah terminal SSH jika dibutuhkan
    window.dispatchEvent(new CustomEvent('run-mission', {
      detail: { cmd: `${m.cmd.trim()}\r` }
    }));
    
    setRunningId(m.id);
  };

  const handleAbort = async () => {
    if (flightControl) {
      try {
        await flightControl.setMode('LAND');
        alert("COMMAND: Misi dibatalkan! Mengubah mode ke LAND");
      } catch (err) {
        alert("ERROR: Gagal mengubah mode ke LAND!");
      }
    }
    
    // Stop program (Ctrl+C)
    window.dispatchEvent(new CustomEvent('terminal-input', { 
      detail: { data: '\x03' } // ASCII for Ctrl+C
    }));
    
    setRunningId(null);
  };

  const handleComplete = () => {
    setRunningId(null);
  };

  return (
    <div className={styles.section}>
      <div className={styles.header}>
        <h3 className={styles.sectionTitle}>MISSION CONTROL</h3>
        <button 
          className={styles.editToggle} 
          onClick={() => setIsEditing(!isEditing)}
        >
          {isEditing ? 'DONE' : 'EDIT'}
        </button>
      </div>

      <div className={styles.missionList}>
        {missions.map(m => (
          <div key={m.id} className={styles.missionItem}>
            {isEditing ? (
              <div className={styles.editingRow}>
                <div className={styles.missionInfo}>
                  <input 
                    className={styles.missionNameEdit} 
                    value={m.name} 
                    onChange={(e) => handleUpdate(m.id, 'name', e.target.value)} 
                    placeholder="Nama Misi" 
                  />
                  <input 
                    className={styles.missionCmdEdit} 
                    value={m.cmd} 
                    onChange={(e) => handleUpdate(m.id, 'cmd', e.target.value)} 
                    placeholder="Perintah rosrun..." 
                  />
                </div>
                <div className={styles.actionGroup}>
                  <button onClick={() => handleDelete(m.id)} className={styles.btnDelete}>🗑</button>
                </div>
              </div>
            ) : (
              <div className={styles.runRow}>
                {runningId === m.id ? (
                  <div className={styles.runningActions}>
                    <ConfirmButton 
                        className={styles.btnAbort}
                        confirmText="SURE?"
                        onConfirm={handleAbort}
                    >
                      ABORT (LAND)
                    </ConfirmButton>
                  </div>
                ) : (
                  <button 
                    onClick={() => handleRun(m)} 
                    className={styles.btnRun}
                    disabled={!isConnected || runningId !== null}
                    title={m.cmd}
                  >
                    ▶ RUN {m.name}
                  </button>
                )}
              </div>
            )}
          </div>
        ))}

        {isEditing && (
          <button onClick={handleAdd} className={styles.btnAdd}>
            + ADD PROGRAM MISI
          </button>
        )}
      </div>
    </div>
  );
};

export default MissionControl;
