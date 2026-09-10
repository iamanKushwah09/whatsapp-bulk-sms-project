import React from 'react';
import { SuperAdminDashboard } from './components/SuperAdminDashboard';

export const App: React.FC = () => {
  return (
    <div className="app-container">
      {/* Top Header Bar */}
      <header className="top-bar" style={{ justifyContent: 'center' }}>
        <div className="logo-group">
          <svg className="logo-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2a10 10 0 0 1 10 10c0 5.523-4.477 10-10 10a9.96 9.96 0 0 1-5.016-1.348L2 22l1.37-4.887A9.96 9.96 0 0 1 2 12C2 6.477 6.477 2 12 2z"/>
          </svg>
          <span>Platform License Server <small style={{ fontSize: '0.75rem', color: 'var(--accent-amber)', fontWeight: 600 }}>Super Admin Console</small></span>
        </div>
      </header>

      {/* Main View Area */}
      <main className="main-content">
        <SuperAdminDashboard />
      </main>
    </div>
  );
};
