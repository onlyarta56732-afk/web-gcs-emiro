
import React, { Suspense, useState, useEffect } from 'react';
import { RosProvider } from './context/RosContext';

// --- CUSTOM TOAST SYSTEM ---
const toastManager = {
  listener: null,
  show: (msg, type = 'info') => {
    if (toastManager.listener) toastManager.listener(msg, type);
    else console.log("Toast: ", msg);
  }
};

// Override native alert globally
window.alert = (msg) => {
  let type = 'info';
  if (typeof msg === 'string') {
    if (msg.toLowerCase().includes('error') || msg.toLowerCase().includes('fail')) type = 'error';
    else if (msg.toLowerCase().includes('success') || msg.includes('✅') || msg.includes('✓')) type = 'success';
    else if (msg.toLowerCase().includes('warning') || msg.includes('⚠️')) type = 'warning';
  }
  toastManager.show(msg, type);
};

const ToastContainer = () => {
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    toastManager.listener = (message, type) => {
      const id = Date.now() + Math.random();
      setToasts(prev => [...prev, { id, message, type }]);
      setTimeout(() => {
        setToasts(prev => prev.filter(t => t.id !== id));
      }, 5000);
    };
    return () => { toastManager.listener = null; };
  }, []);

  return (
    <div style={{ position: 'fixed', bottom: '20px', right: '20px', zIndex: 9999, display: 'flex', flexDirection: 'column', gap: '10px' }}>
      {toasts.map(t => (
        <div key={t.id} style={{
          minWidth: '250px',
          background: t.type === 'error' ? '#ef4444' : t.type === 'success' ? '#10b981' : t.type === 'warning' ? '#f59e0b' : '#3b82f6',
          color: '#fff',
          padding: '12px 16px',
          borderRadius: '8px',
          boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontFamily: 'monospace',
          fontSize: '13px',
          whiteSpace: 'pre-wrap',
          animation: 'slideInRight 0.3s ease-out'
        }}>
          <span>{t.message}</span>
          <button style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', fontSize: '16px', marginLeft: '12px' }} onClick={() => setToasts(prev => prev.filter(x => x.id !== t.id))}>✕</button>
        </div>
      ))}
    </div>
  );
};
// -----------------------------

import Header from './components/Header/Header';
import TelemetryPanel from './components/LeftPanel/LeftPanel';
import VideoFeed from './components/CenterPanel/VideoFeed';
import MapView from './components/CenterPanel/MapView';
import ControlPanel from './components/RightPanel/ControlPanel';
import BottomTerminal from './components/BottomPanel/BottomTerminal';

import './App.css';

// Loading Component
const LoadingSpinner = () => (
  <div className="loading-overlay">
    <div className="loading-spinner"></div>
  </div>
);

// Error Boundary Component
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('App Error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="loading-overlay">
          <div style={{ textAlign: 'center', color: '#e74c3c' }}>
            <h2>⚠ WARNING:  Something went wrong</h2>
            <p>{this.state. error?.message}</p>
            <button 
              onClick={() => window.location.reload()}
              style={{
                marginTop: '20px',
                padding: '10px 20px',
                background: '#3498db',
                color: 'white',
                border: 'none',
                borderRadius:  '6px',
                cursor:  'pointer',
                fontSize:  '14px',
                fontWeight: '600'
              }}
            >
              RELOAD APPLICATION
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

function App() {
  // Panel visibility states
  const [showTelemetry, setShowTelemetry] = useState(true);
  const [showVideo, setShowVideo] = useState(true);
  const [showMap, setShowMap] = useState(false);
  const [showControl, setShowControl] = useState(true);
  const [showTerminal, setShowTerminal] = useState(false);
  const [terminalHeight, setTerminalHeight] = useState(300);

  useEffect(() => {
    // Listen for custom events to manually open terminal from external panels
    const handleOpenTerminal = () => setShowTerminal(true);
    window.addEventListener('open-terminal', handleOpenTerminal);

    return () => {
      window.removeEventListener('open-terminal', handleOpenTerminal);
    };
  }, []);

  // Calculate dynamic grid layout based on visible panels
  const getGridLayout = () => {
    const hasCenterContent = showVideo || showMap || showTerminal;
    
    // Count visible side panels
    const leftVisible = showTelemetry;
    const rightVisible = showControl;
    const centerVisible = hasCenterContent;

    // Build grid template based on what's visible
    const columns = [];
    
    if (leftVisible) columns.push('300px');
    if (centerVisible) columns.push('1fr');
    if (rightVisible) columns.push('340px');

    // If no columns, show at least center area
    if (columns.length === 0) return '1fr';
    
    return columns.join(' ');
  };

  // Check if there's any content to show
  const hasContent = showTelemetry || showVideo || showMap || showControl || showTerminal;

  // Show main app directly (no login required)
  return (
    <ErrorBoundary>
      <RosProvider>
        <Suspense fallback={<LoadingSpinner />}>
          <div className="app-container">
            <ToastContainer />
            <Header 
              showTelemetry={showTelemetry}
              setShowTelemetry={setShowTelemetry}
              showVideo={showVideo}
              setShowVideo={setShowVideo}
              showMap={showMap}
              setShowMap={setShowMap}
              showControl={showControl}
              setShowControl={setShowControl}
              showTerminal={showTerminal}
              setShowTerminal={setShowTerminal}

            />
            
            {hasContent ?  (
              <div 
                className="main-content" 
                style={{ 
                  gridTemplateColumns: getGridLayout()
                }}
              >
                {/* Left Panel - Telemetry */}
                {showTelemetry && (
                  <div className="left-panel">
                    <TelemetryPanel />
                  </div>
                )}
                
                {/* Center Panel - Video + Map + Terminal */}
                {(showVideo || showMap || showTerminal) && (
                  <div className="center-panel">
                    {showVideo && <VideoFeed />}
                    {showMap && <MapView />}
                    
                    <BottomTerminal 
                      isOpen={showTerminal} 
                      onClose={() => setShowTerminal(false)}
                      onHeightChange={setTerminalHeight}
                    />
                  </div>
                )}
                
                {/* Right Panel - Controls */}
                {showControl && (
                  <div className="right-panel">
                    <ControlPanel />
                  </div>
                )}
              </div>
            ) : (
              <div className="empty-state">
                <div className="empty-content">
                  <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="#3498db" strokeWidth="2">
                    <rect x="3" y="3" width="7" height="7"></rect>
                    <rect x="14" y="3" width="7" height="7"></rect>
                    <rect x="3" y="14" width="7" height="7"></rect>
                    <rect x="14" y="14" width="7" height="7"></rect>
                  </svg>
                  <h3>No Panels Visible</h3>
                  <p>Enable at least one panel from the layout menu to view content.</p>
                </div>
              </div>
            )}


          </div>
        </Suspense>
      </RosProvider>
    </ErrorBoundary>
  );
}

export default App;