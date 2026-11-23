import React from 'react';
import ReactDOM from 'react-dom/client';

export function SettingsApp() {
  return (
    <div style={{ padding: '16px', fontFamily: 'sans-serif' }}>
      <h2>Redline Project Settings</h2>
      <p>Configure Redline policies and safety net.</p>
    </div>
  );
}

const root = document.getElementById('root');
if (root) {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <SettingsApp />
    </React.StrictMode>,
  );
}
