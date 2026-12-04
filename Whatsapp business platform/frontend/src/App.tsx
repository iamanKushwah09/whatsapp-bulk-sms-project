import React, { useState, useEffect } from 'react';
import { Navbar } from './components/Navbar';
import { ActivationView } from './components/ActivationView';
import { LoginView } from './components/LoginView';
import { MetaConfigCard } from './components/MetaConfigCard';
import { TemplateCampaignStudio } from './components/TemplateCampaignStudio';
import { ContactsManager } from './components/ContactsManager';
import { CampaignHistory } from './components/CampaignHistory';
import { TemplateManager } from './components/TemplateManager';
import { ErpIntegrationView } from './components/ErpIntegrationView';
import { LiveInboxView } from './components/LiveInboxView';
import { Sparkles, Users, History, Loader2, Layers, Laptop, MessageSquare } from 'lucide-react';
import api from './services/api';

export const App: React.FC = () => {
  const [initLoading, setInitLoading] = useState(true);
  const [isActivated, setIsActivated] = useState(false);
  const [showActivation, setShowActivation] = useState(false);

  // Auth & License State
  const [token, setToken] = useState<string | null>(localStorage.getItem('wa_cloud_token'));
  const [user, setUser] = useState<any>(() => {
    const saved = localStorage.getItem('wa_cloud_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [license, setLicense] = useState<any>(null);

  // Navigation Tab
  const [activeTab, setActiveTab] = useState<'inbox' | 'campaign' | 'templates' | 'contacts' | 'history' | 'erp'>('inbox');

  const checkStatus = async () => {
    try {
      const res = await api.get('/activation/status');
      // If system has license or user is logged in, station is operational
      if (res.data?.has_license || res.data?.activated || token) {
        setIsActivated(true);
      } else {
        setIsActivated(Boolean(res.data?.activated));
      }
      setLicense(res.data);

      if (token) {
        const profRes = await api.get('/auth/profile').catch(() => null);
        if (profRes?.data?.user) {
          setUser(profRes.data.user);
          localStorage.setItem('wa_cloud_user', JSON.stringify(profRes.data.user));
          if (profRes.data.license) setLicense(profRes.data.license);
        }
      }
    } catch (e) {
      console.error('checkStatus error:', e);
      if (token) {
        setIsActivated(true);
      }
    } finally {
      setInitLoading(false);
    }
  };

  useEffect(() => {
    checkStatus();
    const interval = setInterval(checkStatus, 10000); // Live sync every 10 seconds
    return () => clearInterval(interval);
  }, [token]);

  const handleActivated = (newToken: string, newUser: any, newLicense: any) => {
    setToken(newToken);
    setUser(newUser);
    setLicense(newLicense);
    setIsActivated(true);
    setShowActivation(false);
  };

  const handleLoggedIn = (newToken: string, newUser: any, newLicense: any) => {
    setToken(newToken);
    setUser(newUser);
    setLicense(newLicense);
  };

  const handleLogout = () => {
    localStorage.removeItem('wa_cloud_token');
    localStorage.removeItem('wa_cloud_user');
    setToken(null);
    setUser(null);
    window.location.reload();
  };

  if (initLoading) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
        gap: 12
      }}>
        <Loader2 size={36} className="wa-spin" style={{ color: 'var(--accent-green)' }} />
        <div style={{ fontSize: '0.9rem', color: '#64748b', fontWeight: 600 }}>
          Starting WhatsApp Business SMS...
        </div>
      </div>
    );
  }

  // 1. If not authenticated -> always show LoginView by default (any device can log in directly).
  // New clients can click "Activate with License Key" on LoginView to open ActivationView.
  if (!token) {
    if (showActivation) {
      return (
        <ActivationView
          onActivated={handleActivated}
          onGoToLogin={() => {
            setIsActivated(true);
            setShowActivation(false);
          }}
        />
      );
    }

    return (
      <LoginView
        license={license}
        onLoggedIn={handleLoggedIn}
        onGoToActivation={() => setShowActivation(true)}
      />
    );
  }

  // 3. Authenticated Dashboard
  return (
    <div className="app-container">
      <Navbar
        user={user}
        license={license}
        onRefreshLicense={checkStatus}
        onLogout={handleLogout}
      />

      <main className="main-content">
        {/* Navigation Tabs at the very top of content */}
        <div className="tabs-nav" style={{ marginBottom: 16 }}>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'inbox' ? 'active' : ''}`}
            onClick={() => setActiveTab('inbox')}
            style={{
              background: activeTab === 'inbox' ? 'rgba(5, 150, 105, 0.1)' : undefined,
              color: activeTab === 'inbox' ? '#059669' : undefined,
              borderColor: activeTab === 'inbox' ? '#059669' : undefined,
              fontWeight: 700
            }}
          >
            <MessageSquare size={16} />
            <span>Live Inbox</span>
          </button>

          <button
            type="button"
            className={`tab-btn ${activeTab === 'erp' ? 'active' : ''}`}
            onClick={() => setActiveTab('erp')}
            style={{
              background: activeTab === 'erp' ? 'rgba(37, 99, 235, 0.1)' : undefined,
              color: activeTab === 'erp' ? '#2563eb' : undefined,
              borderColor: activeTab === 'erp' ? '#2563eb' : undefined,
              fontWeight: 700
            }}
          >
            <Laptop size={16} />
            <span>API Connect</span>
          </button>

          <button
            type="button"
            className={`tab-btn ${activeTab === 'campaign' ? 'active' : ''}`}
            onClick={() => setActiveTab('campaign')}
          >
            <Sparkles size={16} />
            <span>Template Campaign Studio</span>
          </button>

          <button
            type="button"
            className={`tab-btn ${activeTab === 'templates' ? 'active' : ''}`}
            onClick={() => setActiveTab('templates')}
          >
            <Layers size={16} />
            <span>Meta Templates Manager</span>
          </button>

          <button
            type="button"
            className={`tab-btn ${activeTab === 'contacts' ? 'active' : ''}`}
            onClick={() => setActiveTab('contacts')}
          >
            <Users size={16} />
            <span>Contacts & Groups</span>
          </button>

          <button
            type="button"
            className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`}
            onClick={() => setActiveTab('history')}
          >
            <History size={16} />
            <span>SMS Send History</span>
          </button>
        </div>

        {/* Tab Content */}
        {activeTab === 'inbox' && (
          <LiveInboxView />
        )}

        {activeTab === 'erp' && (
          <ErpIntegrationView user={user} license={license} />
        )}

        {activeTab === 'campaign' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <MetaConfigCard onStatusChanged={checkStatus} />
            <TemplateCampaignStudio
              onCampaignComplete={checkStatus}
              onGoToTemplatesManager={() => setActiveTab('templates')}
            />
          </div>
        )}

        {activeTab === 'templates' && (
          <TemplateManager onTemplateCreated={checkStatus} />
        )}

        {activeTab === 'contacts' && (
          <ContactsManager />
        )}

        {activeTab === 'history' && (
          <CampaignHistory />
        )}
      </main>

      <footer style={{
        marginTop: 32,
        padding: '20px 20px 28px',
        textAlign: 'center',
        borderTop: '1px solid #e2e8f0',
        background: '#ffffff',
        color: '#64748b',
        fontSize: '0.82rem',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 6
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, color: '#1e293b' }}>
          <span>WhatsApp Business Cloud API & ERP Station</span>
          <span style={{ color: '#cbd5e1' }}>•</span>
          <span style={{ color: '#16a34a', fontSize: '0.75rem', background: '#dcfce7', padding: '2px 8px', borderRadius: 12, fontWeight: 700 }}>
            v1.0 Production
          </span>
        </div>
        <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
          © {new Date().getFullYear()} <strong style={{ color: '#0f172a' }}>Logic First Technologies</strong>. All rights reserved.
        </div>
      </footer>
    </div>
  );
};
