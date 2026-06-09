import { WebSocketServer } from 'ws';
import { Client as SSHClient } from 'ssh2';
import http from 'http';
import os from 'os';
import pty from 'node-pty';

const server = http.createServer();
const wss = new WebSocketServer({ server });

console.log('Terminal/SSH WebSocket Server starting...');

const shell = os.platform() === 'win32' ? 'powershell.exe' : 'bash';

wss.on('connection', (ws) => {
  console.log('New WebSocket connection');
  
  let sshClient = null;
  let sshStream = null;
  let isSSHConnected = false;
  
  // Local PTY instance
  let localPty = null;

  function safeSend(data) {
    try {
      if (ws.readyState === 1) { // OPEN
        ws.send(JSON.stringify(data));
      }
    } catch (e) {
      console.error('Send error:', e.message);
    }
  }

  function cleanupSSH() {
    isSSHConnected = false;
    if (sshStream) {
      try { sshStream.end(); } catch (e) {}
      try { sshStream.destroy(); } catch (e) {}
      sshStream = null;
    }
    if (sshClient) {
      try { sshClient.end(); } catch (e) {}
      try { sshClient.destroy(); } catch (e) {}
      sshClient = null;
    }
  }
  
  function cleanupLocal() {
    if (localPty) {
      try { localPty.kill(); } catch (e) {}
      localPty = null;
    }
  }

  function cleanupAll() {
    cleanupSSH();
    cleanupLocal();
  }

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message.toString());
      
      // ======================================
      // LOCAL PTY HANDLING
      // ======================================
      if (data.type === 'local-connect') {
        if (localPty) cleanupLocal(); // reset
        
        console.log('Starting local PTY session...');
        localPty = pty.spawn(shell, [], {
          name: 'xterm-color',
          cols: data.cols || 80,
          rows: data.rows || 24,
          cwd: process.env.HOME || process.env.USERPROFILE,
          env: process.env
        });
        
        localPty.onData((out) => {
          safeSend({ type: 'local-output', data: out });
        });
        
        localPty.onExit(() => {
          console.log('Local PTY session exited.');
          safeSend({ type: 'local-disconnected' });
          cleanupLocal();
        });
        
      } else if (data.type === 'local-data' && localPty) {
        localPty.write(data.data);
      } else if (data.type === 'local-resize' && localPty) {
        try {
          localPty.resize(data.cols, data.rows);
        } catch(e) {}
        
      // ======================================
      // SSH HANDLING
      // ======================================
      } else if (data.type === 'ssh-connect') {
        const { host, port, username, password } = data;
        
        if (isSSHConnected || sshClient) {
          safeSend({ type: 'error', message: 'Already connected' });
          return;
        }
        
        console.log(`Connecting to SSH: ${username}@${host}:${port}...`);
        
        sshClient = new SSHClient();
        
        let timeout = setTimeout(() => {
          console.error('Connection timeout');
          safeSend({ type: 'error', message: 'Connection timeout' });
          cleanupSSH();
        }, 30000);
        
        sshClient.on('ready', () => {
          clearTimeout(timeout);
          console.log('SSH ready');
          isSSHConnected = true;
          
          safeSend({ type: 'ssh-connected', message: 'Connected' });
          
          sshClient.shell({
            term: 'xterm-256color',
            cols: data.cols || 80,
            rows: data.rows || 24
          }, (err, stream) => {
            if (err) {
              console.error('Shell error:', err.message);
              safeSend({ type: 'error', message: 'Shell failed: ' + err.message });
              cleanupSSH();
              return;
            }
            
            console.log('SSH Shell created');
            sshStream = stream;
            
            stream.on('data', (d) => {
              safeSend({ type: 'ssh-output', data: d.toString() });
            });
            
            stream.on('close', () => {
              console.log('Stream closed');
              safeSend({ type: 'ssh-disconnected', message: 'Session closed' });
              cleanupSSH();
            });
            
            stream.on('error', (e) => {
              console.error('Stream error:', e.message);
              cleanupSSH();
            });
          });
        });
        
        sshClient.on('error', (err) => {
          clearTimeout(timeout);
          let msg = 'Connection failed';
          if (err.level === 'client-authentication') msg = 'Authentication failed';
          else if (err.code === 'ECONNREFUSED') msg = 'Connection refused';
          else if (err.code === 'ETIMEDOUT') msg = 'Timeout';
          else if (err.code === 'ENOTFOUND') msg = 'Host not found';
          
          safeSend({ type: 'error', message: msg });
          cleanupSSH();
        });
        
        sshClient.on('close', () => {
          clearTimeout(timeout);
          if (isSSHConnected) {
            safeSend({ type: 'ssh-disconnected', message: 'Connection closed' });
          }
          cleanupSSH();
        });
        
        try {
          safeSend({ type: 'ssh-connecting', message: 'Connecting...' });
          sshClient.connect({
            host,
            port: port || 22,
            username,
            password,
            readyTimeout: 20000,
            keepaliveInterval: 5000
          });
        } catch (e) {
          clearTimeout(timeout);
          safeSend({ type: 'error', message: e.message });
          cleanupSSH();
        }
        
      } else if (data.type === 'ssh-data' && sshStream) {
        try { sshStream.write(data.data); } catch (e) {}
      } else if (data.type === 'ssh-resize' && sshStream) {
        try { sshStream.setWindow(data.rows, data.cols); } catch (e) {}
      } else if (data.type === 'ssh-disconnect') {
        cleanupSSH();
      }
      
    } catch (e) {
      console.error('Message error:', e.message);
    }
  });
  
  ws.on('close', () => {
    console.log('WebSocket closed');
    cleanupAll();
  });
  
  ws.on('error', (e) => {
    console.error('WebSocket error:', e.message);
    cleanupAll();
  });
});

server.listen(3001, '0.0.0.0', () => {
  console.log('Terminal/SSH Server running on port 3001');
});
