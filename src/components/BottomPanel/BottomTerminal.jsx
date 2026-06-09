import { useState, useRef, useEffect } from 'react';
import Terminal from '../Terminal/Terminal';
import './BottomTerminal.css';

const BottomTerminal = ({ isOpen, onClose, onHeightChange }) => {
  const [terminals, setTerminals] = useState([{ id: 1, title: 'Terminal 1' }]);
  const [activeTerminalId, setActiveTerminalId] = useState(1);
  const [panelHeight, setPanelHeight] = useState(200);
  const [isResizing, setIsResizing] = useState(false);
  const [globalSshStatus, setGlobalSshStatus] = useState(false);
  const [sshConnectedTerminals, setSshConnectedTerminals] = useState(new Set());
  const panelRef = useRef(null);
  const nextTerminalId = useRef(2);

  useEffect(() => {
    const handleGlobalSshUpdate = (e) => {
      // Buka otomatis terminal jetson panel ketika terhubung
      setGlobalSshStatus(e.detail.connected);
      setSshConnectedTerminals(prev => {
        const newSet = new Set(prev);
        if (e.detail.connected) {
          newSet.add(e.detail.terminalId);
        } else {
          newSet.delete(e.detail.terminalId);
        }
        return newSet;
      });
    };
    window.addEventListener('ssh-status-update', handleGlobalSshUpdate);
    return () => window.removeEventListener('ssh-status-update', handleGlobalSshUpdate);
  }, []);


  useEffect(() => {
    const handleRunMission = (e) => {
      const cmd = e.detail.cmd;
      let targetTerminalId = activeTerminalId;

      // REQUIREMENT: Jika button misi ditekan dan belum ada terminal ssh lain terbuka var selain core
      // (asumsikan ID=1 adalah core)
      if (activeTerminalId === 1 || terminals.length === 1) {
        if (terminals.length === 1) {
          // Buat terminal baru otomatis
          const newTerminalId = nextTerminalId.current;
          const newTerminal = { id: newTerminalId, title: "Terminal 2" };
          setTerminals(prev => [...prev, newTerminal]);
          setActiveTerminalId(newTerminal.id);
          targetTerminalId = newTerminalId;
          nextTerminalId.current += 1;
        } else {
          // Cari terminal selain 1
          const otherTerminal = terminals.find(t => t.id !== 1);
          if (otherTerminal) {
            setActiveTerminalId(otherTerminal.id);
            targetTerminalId = otherTerminal.id;
          }
        }
      }

      // Beri sedikit jeda agar DOM render terminal baru, lalu auto SSH login dan jalankan command
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('ssh-auto-login', { detail: { terminalId: targetTerminalId } }));
        // Jeda ekstra agar WebSocket SSH tersambung ke backend SSH
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent('terminal-input', { 
            detail: { data: cmd } 
          }));
        }, 1500); // 1.5s
      }, 100);
    };

    window.addEventListener('run-mission', handleRunMission);
    return () => window.removeEventListener('run-mission', handleRunMission);
  }, [activeTerminalId, terminals]); // depends on terminals to know lengths etc

  // Notify parent about height changes
  useEffect(() => {
    if (onHeightChange) {
      onHeightChange(panelHeight);
    }
  }, [panelHeight, onHeightChange]);

  // AUTO-RENUMBER:  Update terminal titles when terminals change
  useEffect(() => {
    setTerminals(prevTerminals => 
      prevTerminals.map((terminal, index) => ({
        ...terminal,
        title: `Terminal ${index + 1}`
      }))
    );
  }, [terminals. length]); // Only when count changes

  // Handle resize dengan mouse drag
  const handleMouseDown = (e) => {
    setIsResizing(true);
    e.preventDefault();
  };

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!isResizing) return;

      const newHeight = window.innerHeight - e.clientY;
      
      const minHeight = 120;
      const maxHeight = window. innerHeight * 0.7;
      
      if (newHeight >= minHeight && newHeight <= maxHeight) {
        setPanelHeight(newHeight);
      }
    };

    const handleMouseUp = () => {
      setIsResizing(false);
    };

    if (isResizing) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  // Tambah terminal baru
  const handleAddTerminal = () => {
    const newTerminal = {
      id:  nextTerminalId. current,
      title: `Terminal ${terminals.length + 1}` // Will be auto-updated by useEffect
    };
    setTerminals([... terminals, newTerminal]);
    setActiveTerminalId(newTerminal.id);
    nextTerminalId.current += 1;
  };

  // Hapus terminal
  const handleCloseTerminal = (terminalId) => {
    if (terminals. length === 1) {
      return;
    }

    const newTerminals = terminals.filter(t => t.id !== terminalId);
    setTerminals(newTerminals);

    // Jika terminal yang ditutup adalah yang aktif, pindah ke terminal lain
    if (activeTerminalId === terminalId) {
      setActiveTerminalId(newTerminals[0].id);
    }
  };

  // Ganti nama terminal
  const handleRenameTerminal = (terminalId) => {
    const terminal = terminals.find(t => t.id === terminalId);
    const currentNumber = terminals.findIndex(t => t.id === terminalId) + 1;
    const newTitle = prompt(`Rename Terminal ${currentNumber}:`, terminal.title);
    
    if (newTitle && newTitle.trim()) {
      setTerminals(terminals.map(t => 
        t.id === terminalId ?  { ...t, title: newTitle.trim(), customName: true } : t
      ));
    }
  };

  // Reset terminal (kill and respawn by changing ID)
  const handleResetTerminal = () => {
    const newId = nextTerminalId.current++;
    setTerminals(terminals.map(t => 
      t.id === activeTerminalId ? { ...t, id: newId } : t
    ));
    setActiveTerminalId(newId);
  };

  return (
    <div 
      ref={panelRef}
      className={`bottom-terminal-panel ${isResizing ? 'resizing' : ''}`}
      style={{ height: `${panelHeight}px`, display: isOpen ? 'flex' : 'none' }}
    >
      {/* Resize Handle */}
      <div 
        className="resize-handle"
        onMouseDown={handleMouseDown}
      >
        <div className="resize-handle-bar" />
      </div>

      {/* Header dengan Tabs */}
      <div className="terminal-header">
        <div className="terminal-tabs">
          {terminals.map((terminal, index) => (
            <div
              key={terminal.id}
              className={`terminal-tab ${activeTerminalId === terminal. id ? 'active' : ''}`}
              onClick={() => setActiveTerminalId(terminal.id)}
              onDoubleClick={() => handleRenameTerminal(terminal.id)}
            >
              <span className="terminal-tab-title">
                {terminal.customName ? terminal.title : `Terminal ${index + 1}`}
              </span>
              {terminals.length > 1 && terminal.id !== 1 && (
                <button
                  className="terminal-tab-close"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCloseTerminal(terminal.id);
                  }}
                  title="Close terminal"
                >
                  CLOSE
                </button>
              )}
            </div>
          ))}
          
          {/* Button Add Terminal */}
          <button
            className="terminal-add-btn"
            onClick={handleAddTerminal}
            title="Add new terminal"
          >
            NEW
          </button>
        </div>

        {/* Actions */}
        <div className="terminal-actions">
          <button
            className="terminal-action-btn"
            style={{ borderColor: '#64ffda', color: '#64ffda' }}
            onClick={() => window.dispatchEvent(new CustomEvent('ssh-login', { detail: { terminalId: activeTerminalId }}))}
            title="Connect active terminal to Jetson SSH"
          >
            SSH JETSON
          </button>

          <button
            className="terminal-action-btn"
            onClick={handleResetTerminal}
            title="Restart current terminal session"
            disabled={activeTerminalId === 1 || sshConnectedTerminals.has(activeTerminalId)}
            style={{ opacity: (activeTerminalId === 1 || sshConnectedTerminals.has(activeTerminalId)) ? 0.4 : 1, cursor: (activeTerminalId === 1 || sshConnectedTerminals.has(activeTerminalId)) ? 'not-allowed' : 'pointer' }}
          >
            RESET
          </button>
          
          <button
            className="terminal-action-btn terminal-close-btn"
            onClick={onClose}
            title="Close terminal panel"
          >
            CLOSE PANEL
          </button>
        </div>
      </div>

      {/* Terminal Content Area */}
      <div className="terminal-content-area">
        {terminals.map((terminal) => (
          <Terminal
            key={terminal.id}
            terminalId={terminal.id}
            isActive={activeTerminalId === terminal.id}
          />
        ))}
      </div>

      {/* Status Bar */}
      <div className="terminal-status-bar">
        <div className="status-item">
          <span className={`status-dot ${globalSshStatus ? 'online' : 'offline'}`}></span>
          <span>Jetson:  {globalSshStatus ? 'SSH Connected' : 'Disconnected'}</span>
        </div>
        <div className="status-item">
          <span>Active Terminals: {terminals.length}</span>
        </div>
        <div className="status-item">
          <span>Height: {panelHeight}px</span>
        </div>
      </div>
    </div>
  );
};

export default BottomTerminal;