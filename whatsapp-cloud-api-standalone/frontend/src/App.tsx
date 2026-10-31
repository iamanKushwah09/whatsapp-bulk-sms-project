import React, { useState, useEffect } from 'react';
import { Navbar } from './components/Navbar';
import { ActivationView } from './components/ActivationView';
import { LoginView } from './components/LoginView';
import { MetaConfigCard } from './components/MetaConfigCard';
import { TemplateCampaignStudio } from './components/TemplateCampaignStudio';
import { ContactsManager } from './components/ContactsManager';
import { CampaignHistory } from './components/CampaignHistory';
import { TemplateManager } from './components/TemplateManager';
import { Sparkles, Users, History, Loader2, Layers } from 'lucide-react';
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
  const [activeTab, setActiveTab] = useState<'campaign' | 'templates' | 'contacts' | 'history'>('campaign');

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

  // 1. If not authenticated
  if (!token) {
    if (showActivation || !isActivated) {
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
        {/* Top: Meta Cloud API Connection Card */}
        <div style={{ marginBottom: 20 }}>
          <MetaConfigCard onStatusChanged={checkStatus} />
        </div>

        {/* Navigation Tabs */}
        <div className="tabs-nav">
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
        {activeTab === 'campaign' && (
          <TemplateCampaignStudio
            onCampaignComplete={checkStatus}
            onGoToTemplatesManager={() => setActiveTab('templates')}
          />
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
    </div>
  );
};

