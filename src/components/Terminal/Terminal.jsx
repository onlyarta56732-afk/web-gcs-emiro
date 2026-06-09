import { useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import { WebLinksAddon } from 'xterm-addon-web-links';
import 'xterm/css/xterm.css';
import './Terminal.css';

const Terminal = ({ terminalId, isActive }) => {
  const terminalRef = useRef(null);
  const xtermRef = useRef(null);
  const fitAddonRef = useRef(null);
  const wsRef = useRef(null);
  const connStateRef = useRef({ mode: 'local', connected: false });
  
  const [connectionMode, setConnectionMode] = useState('local');
  const [isSSHConnected, setIsSSHConnected] = useState(false);
  const [showSSHModal, setShowSSHModal] = useState(false);
  const [sshHost, setSshHost] = useState("");
  const [sshUser, setSshUser] = useState(() => localStorage.getItem("gcs_ssh_user") || "ubuntu");
  const [sshPass, setSshPass] = useState(() => localStorage.getItem("gcs_ssh_pass") || "ubuntu");

  const darkTheme = {
    background: '#0f172a',
    foreground: '#f8fafc',
    cursor: '#3b82f6',
    black: '#000000',
    red: '#ef4444',
    green: '#10b981',
    yellow: '#f59e0b',
    blue: '#3b82f6',
    magenta: '#d946ef',
    cyan: '#06b6d4',
    white: '#e2e8f0',
    brightBlack: '#64748b',
    brightRed: '#f87171',
    brightGreen: '#34d399',
    brightYellow: '#fbbf24',
    brightBlue: '#60a5fa',
    brightMagenta: '#e879f9',
    brightCyan: '#22d3ee',
    brightWhite: '#f8fafc',
  };

  const lightTheme = {
    background: '#ffffff',
    foreground: '#0f172a',
    cursor: '#2563eb',
    black: '#000000',
    red: '#dc2626',
    green: '#059669',
    yellow: '#d97706',
    blue: '#2563eb',
    magenta: '#c026d3',
    cyan: '#0891b2',
    white: '#475569',
    brightBlack: '#94a3b8',
    brightRed: '#ef4444',
    brightGreen: '#10b981',
    brightYellow: '#f59e0b',
    brightBlue: '#3b82f6',
    brightMagenta: '#d946ef',
    brightCyan: '#06b6d4',
    brightWhite: '#0f172a',
  };

  useEffect(() => {
    const handleSSHLoginEvent = (e) => {
      if (e.detail?.terminalId === terminalId) {
        let defaultIp = '';
        if (typeof window !== 'undefined' && window.localStorage) {
           const ips = JSON.parse(window.localStorage.getItem('gcs_saved_ips') || '[]');
           if (ips.length > 0) defaultIp = ips[0];
        }
        setSshHost(defaultIp);
        setShowSSHModal(true);
      }
    };

    const handleSSHAutoLoginEvent = (e) => {
      if (e.detail?.terminalId === terminalId) {
        if (connectionMode === 'ssh' && isSSHConnected) return; // already connected
        
        let defaultIp = '';
        if (typeof window !== 'undefined' && window.localStorage) {
           const ips = JSON.parse(window.localStorage.getItem('gcs_saved_ips') || '[]');
           if (ips.length > 0) defaultIp = ips[0];
           else defaultIp = e.detail.host || '192.168.30.102'; // fallback
        }
        
        setSshHost(defaultIp);
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ 
            type: 'ssh-connect', 
            host: defaultIp.trim() || '192.168.30.102', 
            port: 22, 
            username: sshUser.trim() || 'ubuntu', 
            password: sshPass || 'ubuntu'
          }));
        }
      }
    };
    window.addEventListener('ssh-login', handleSSHLoginEvent);
    window.addEventListener('ssh-auto-login', handleSSHAutoLoginEvent);
    return () => {
      window.removeEventListener('ssh-login', handleSSHLoginEvent);
      window.removeEventListener('ssh-auto-login', handleSSHAutoLoginEvent);
    };
  }, [terminalId]);

  const getActiveTheme = () => {
    return document.documentElement.getAttribute('data-theme') === 'light' ? lightTheme : darkTheme;
  };


  useEffect(() => {
    const xterm = new XTerm({
      cursorBlink: true,
      fontSize: 14,
      fontFamily: 'Consolas, "Courier New", monospace',
      theme: getActiveTheme(),
    });

    const fitAddon = new FitAddon();
    xterm.loadAddon(fitAddon);
    xterm.loadAddon(new WebLinksAddon());

    xterm.open(terminalRef.current);
    fitAddon.fit();

    xtermRef.current = xterm;
    fitAddonRef.current = fitAddon;

    connectLocalPty(xterm, fitAddon);

    const handleResize = () => {
      if (fitAddonRef.current) {
        requestAnimationFrame(() => fitAddonRef.current.fit());
      }
    };

    const resizeObserver = new ResizeObserver(() => {
      handleResize();
    });

    if (terminalRef.current) {
      resizeObserver.observe(terminalRef.current);
    }

    window.addEventListener('resize', handleResize);

    const themeObserver = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.attributeName === 'data-theme') {
          xterm.options.theme = getActiveTheme();
        }
      });
    });
    themeObserver.observe(document.documentElement, { attributes: true });

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      themeObserver.disconnect();

      if (xterm._globalInputListener) {
        window.removeEventListener('terminal-input', xterm._globalInputListener);
      }
      if (wsRef.current) {
        wsRef.current.close();
      }
      xterm.dispose();
    };
  }, [terminalId]);

  useEffect(() => {
    if (isActive && fitAddonRef.current) {
      setTimeout(() => fitAddonRef.current.fit(), 100);
    }
  }, [isActive]);

  useEffect(() => {
    const handleGlobalTerminalInput = (e) => {
      // Hanya kirim input command ke active terminal tab
      if (!isActive) return;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        const { data } = e.detail;
        if (connectionMode === 'ssh' && isSSHConnected) {
          wsRef.current.send(JSON.stringify({ type: 'ssh-data', data }));
        } else {
          wsRef.current.send(JSON.stringify({ type: 'local-data', data }));
        }
      }
    };

    window.addEventListener('terminal-input', handleGlobalTerminalInput);
    return () => window.removeEventListener('terminal-input', handleGlobalTerminalInput);
  }, [isActive, connectionMode, isSSHConnected]);

  const connectLocalPty = (xterm, fitAddon) => {
    try {
      const ws = new WebSocket('ws://localhost:3001');
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({
          type: 'local-connect',
          cols: xterm.cols,
          rows: xterm.rows
        }));
      };

      ws.onmessage = (event) => {
        const message = JSON.parse(event.data);
        
        // Handling for both Local and SSH states
        switch (message.type) {
          // LOCAL PTY
          case 'local-output':
            xterm.write(message.data, () => {
              if (xterm.buffer.active.viewportY === xterm.buffer.active.baseY) {
                xterm.scrollToBottom();
              }
            });
            break;
          case 'local-disconnected':
            xterm.writeln('\r\n\x1b[1;33m[Local terminal process exited. Refresh to reconnect.]\x1b[0m');
            break;
            
          // SSH
          case 'ssh-connecting':
            xterm.writeln(`\r\n\x1b[1;33m${message.message}\x1b[0m`);
            break;
          case 'ssh-connected':
            xterm.writeln(`\r\n\x1b[1;32m✓ ${message.message}\x1b[0m\r\n`);
            setConnectionMode('ssh');
            setIsSSHConnected(true);
            connStateRef.current = { mode: 'ssh', connected: true };
            window.dispatchEvent(new CustomEvent('ssh-status-update', { detail: { connected: true, terminalId } }));
            xterm.scrollToBottom();
            break;
          case 'ssh-output':
            xterm.write(message.data, () => {
              if (xterm.buffer.active.viewportY === xterm.buffer.active.baseY) {
                xterm.scrollToBottom();
              }
            });
            break;
          case 'ssh-disconnected':
            xterm.writeln(`\r\n\x1b[1;33m⚠ ${message.message}\x1b[0m\r\n`);
            setConnectionMode('local');
            setIsSSHConnected(false);
            connStateRef.current = { mode: 'local', connected: false };
            window.dispatchEvent(new CustomEvent('ssh-status-update', { detail: { connected: false, terminalId } }));
            // Reconnect local PTY when SSH exits
            ws.send(JSON.stringify({ type: 'local-connect', cols: xterm.cols, rows: xterm.rows }));
            break;

          // ERROR
          case 'error':
            xterm.writeln(`\r\n\x1b[0;31m✗ ${message.message}\x1b[0m\r\n`);
            break;
        }
      };

      ws.onerror = (error) => {
        xterm.writeln('\r\n\x1b[0;31m✗ WebSocket connection failed. Ensure server is running on port 3001.\x1b[0m\r\n');
      };

      // Handle keypresses directly to backend
      xterm.onData((data) => {
        if (ws.readyState === WebSocket.OPEN) {
          if (connStateRef.current.mode === 'ssh' && connStateRef.current.connected) {
            ws.send(JSON.stringify({ type: 'ssh-data', data }));
          } else {
            ws.send(JSON.stringify({ type: 'local-data', data }));
          }
        }
      });

      // Cleanup is handled in useEffect
      
      // Handle Resize
      xterm.onResize(({ cols, rows }) => {
        if (ws.readyState === WebSocket.OPEN) {
          if (connStateRef.current.mode === 'ssh' && connStateRef.current.connected) {
            ws.send(JSON.stringify({ type: 'ssh-resize', cols, rows }));
          } else {
            ws.send(JSON.stringify({ type: 'local-resize', cols, rows }));
          }
        }
      });

    } catch (err) {
      xterm.writeln(`\r\n\x1b[0;31m✗ ${err.message}\x1b[0m\r\n`);
    }
  };

  return (
    <div 
      className="terminal-container" 
      style={{ display: isActive ? 'block' : 'none' }}
    >
      <div ref={terminalRef} className="terminal-content" />
      {isSSHConnected && (
        <div style={{
          position: 'absolute',
          top: '8px',
          right: '8px',
          padding: '4px 8px',
          background: 'rgba(100, 255, 218, 0.2)',
          border: '1px solid #64ffda',
          borderRadius: '4px',
          fontSize: '10px',
          color: '#64ffda',
          fontWeight: '600',
          zIndex: 10
        }}>
          ● SSH (Internal)
        </div>
      )}
      
      {showSSHModal && (
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.8)', zIndex: 20, display: 'flex',
          alignItems: 'center', justifyContent: 'center'
        }}>
          <div style={{
            background: '#1e293b', padding: '20px', borderRadius: '8px',
            border: '1px solid #334155', width: '320px', display: 'flex', flexDirection: 'column', gap: '12px',
            boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.5)'
          }}>
            <h3 style={{ margin: '0', color: '#f8fafc', fontSize: '16px', display: 'flex', justifyContent: 'space-between' }}>
              <span>Connect SSH to Jetson</span>
              <span style={{cursor: 'pointer', color: '#94a3b8'}} onClick={() => setShowSSHModal(false)}>✕</span>
            </h3>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '12px', color: '#94a3b8' }}>IP Address</label>
              <input 
                style={{ padding: '8px', background: '#0f172a', border: '1px solid #475569', color: '#fff', borderRadius: '4px', outline: 'none' }}
                value={sshHost} onChange={(e) => setSshHost(e.target.value)} placeholder="e.g. 192.168.30.102" />
            </div>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '12px', color: '#94a3b8' }}>Username</label>
              <input 
                style={{ padding: '8px', background: '#0f172a', border: '1px solid #475569', color: '#fff', borderRadius: '4px', outline: 'none' }}
                value={sshUser} onChange={(e) => setSshUser(e.target.value)} placeholder="Username" />
            </div>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '12px', color: '#94a3b8' }}>Password</label>
              <input 
                type="password"
                style={{ padding: '8px', background: '#0f172a', border: '1px solid #475569', color: '#fff', borderRadius: '4px', outline: 'none' }}
                value={sshPass} onChange={(e) => setSshPass(e.target.value)} placeholder="Password" />
            </div>
            
            <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
              <button 
                style={{ flex: 1, padding: '10px', background: '#3b82f6', border: 'none', color: '#fff', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
                onClick={() => {
                  try {
                    localStorage.setItem('gcs_ssh_user', sshUser);
                    localStorage.setItem('gcs_ssh_pass', sshPass);
                  } catch(e) {}
                  
                  if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
                    wsRef.current.send(JSON.stringify({ 
                      type: 'ssh-connect', 
                      host: sshHost.trim(), 
                      port: 22, 
                      username: sshUser.trim(), 
                      password: sshPass
                    }));
                    setShowSSHModal(false);
                  } else {
                    alert('Terminal backend disconnected!');
                  }
                }}>CONNECT</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Terminal;
