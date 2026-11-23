import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles.css';

export function App() {
  return (
    <div className="redline-app">
      <h2>Redline</h2>
      <p>Pull requests for Jira work items.</p>
    </div>
  );
}

const root = document.getElementById('root');
if (root) {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
