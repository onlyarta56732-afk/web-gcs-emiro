const { app, BrowserWindow, Menu, } = require('electron');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const wifi = require('node-wifi');

// Init node-wifi
wifi.init({
  iface: null // network interface, choose random default
});

function getFallbackConnection() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return {
          ssid: name, // Using the network adapter name as SSID fallback
          quality: 100, // Spoof full quality
          signal_level: -50
        };
      }
    }
  }
  return null;
}

function startWifiMonitor(win) {
  setInterval(async () => {
    try {
      const connections = await wifi.getCurrentConnections();
      if (connections && connections.length > 0) {
        const conn = connections[0];
        win.webContents.send('wifi-status', {
          ssid: conn.ssid || 'Unknown',
          quality: conn.quality || 100,
          signal_level: conn.signal_level || 0
        });
      } else {
        const fallback = getFallbackConnection();
        if (fallback) {
          win.webContents.send('wifi-status', fallback);
        } else {
          win.webContents.send('wifi-status', {
            ssid: '-',
            quality: 0,
            signal_level: 0
          });
        }
      }
    } catch (err) {
      console.error('Wi-Fi monitor error:', err.message);
      const fallback = getFallbackConnection();
      if (fallback) {
        win.webContents.send('wifi-status', fallback);
      } else {
        win.webContents.send('wifi-status', { ssid: '-', quality: 0, signal_level: 0 });
      }
    }
  }, 2000);
}

let mainWindow;
let backendProcess;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    fullscreen: true,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      backgroundThrottling: false
    }
  });

  // Remove default OS menus
  Menu.setApplicationMenu(null);
  
  // Force strict fullscreen regardless of OS manager behavior
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.maximize();
    setTimeout(() => {
      mainWindow.setFullScreen(true);
    }, 200);
  });
  
  const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;

  if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
  } else {
    mainWindow.loadFile(path.join(__dirname, 'dist', 'index.html'));
  }

  // Monitor Wi-Fi
  startWifiMonitor(mainWindow);

  // Background headless saving to prevent UI freezing on Snapshot/Record!
  mainWindow.webContents.session.on('will-download', (event, item, webContents) => {
    // Determine the save path to default Downloads folder
    const downloadsPath = app.getPath('downloads');
    const folderPath = path.join(downloadsPath, 'GCS_Media');
    const fs = require('fs');
    if (!fs.existsSync(folderPath)) {
       fs.mkdirSync(folderPath, { recursive: true });
    }
    
    const savePath = path.join(folderPath, item.getFilename());
    item.setSavePath(savePath);

    item.on('updated', (event, state) => {
      if (state === 'interrupted') {
        console.log('Download is interrupted but can be resumed');
      }
    });

    item.once('done', (event, state) => {
      if (state === 'completed') {
        console.log('Download successfully completed:', savePath);
      }
    });
  });

  // Prevent DevTools from opening based on user preference
  // mainWindow.webContents.openDevTools();
}

app.whenReady().then(() => {
  const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
  
  // We only spawn the backend in production, because in DEV it is launched
  // concurrently via package.json scripts ("npm run ssh-server").
  // If we spawn it in DEV here too, port 4000 will crash with EADDRINUSE.
  if (!isDev) {
    backendProcess = spawn('node', [path.join(__dirname, 'server', 'ssh-server.js')], {
      stdio: 'inherit',
      env: process.env
    });
  }

  createWindow();

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit();
});

app.on('quit', () => {
  if (backendProcess) {
    backendProcess.kill();
  }
});
