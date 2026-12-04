import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  Sparkles,
  Loader2,
  Unlink,
  HelpCircle,
  Zap,
  Key,
  ExternalLink,
  Settings,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CreditCard,
  Building2,
  Activity,
  RefreshCw
} from 'lucide-react';
import api from '../services/api';

interface MetaConfigCardProps {
  onStatusChanged?: () => void;
}

export const MetaConfigCard: React.FC<MetaConfigCardProps> = ({ onStatusChanged }) => {
  const [config, setConfig] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);

  // Tab State: 'embedded' (1-click industry standard) vs 'manual' (advanced API keys)
  const [connectTab, setConnectTab] = useState<'embedded' | 'manual'>('embedded');

  // Embedded Signup State
  const [embeddedConfig, setEmbeddedConfig] = useState<{
    configured: boolean;
    app_id?: string;
    config_id?: string;
    version?: string;
  } | null>(null);
  const [connectingEmbedded, setConnectingEmbedded] = useState(false);
  const [showEmbeddedSetup, setShowEmbeddedSetup] = useState(false);
  const [quickAppId, setQuickAppId] = useState('');
  const [quickAppSecret, setQuickAppSecret] = useState('');
  const [quickConfigId, setQuickConfigId] = useState('');
  const [savingQuickConfig, setSavingQuickConfig] = useState(false);

  // Manual Form Inputs
  const [phoneId, setPhoneId] = useState('');
  const [token, setToken] = useState('');
  const [wabaId, setWabaId] = useState('');
  const [senderNumber, setSenderNumber] = useState('');

  // Live Meta Account Health, Quality & Direct Action Links
  const [healthData, setHealthData] = useState<any>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);

  const fetchHealth = async () => {
    setLoadingHealth(true);
    try {
      const res = await api.get('/meta/account-health');
      setHealthData(res.data);
    } catch (e) {
      console.error('Failed to fetch account health', e);
    } finally {
      setLoadingHealth(false);
    }
  };

  const fetchConfig = async () => {
    setLoading(true);
    try {
      const [confRes, embedRes] = await Promise.all([
        api.get('/meta/config').catch(() => ({ data: { config: null } })),
        api.get('/meta/embedded-config').catch(() => ({ data: { configured: false } }))
      ]);

      const cfg = confRes.data?.config;
      setConfig(cfg);
      if (cfg) {
        setPhoneId(cfg.phone_number_id || '');
        setWabaId(cfg.waba_id || '');
        setSenderNumber(cfg.sender_number || '');
        if (cfg.status === 'connected') {
          fetchHealth();
        }
      }

      setEmbeddedConfig(embedRes.data || { configured: false });
      if (embedRes.data?.app_id) setQuickAppId(embedRes.data.app_id);
      if (embedRes.data?.config_id) setQuickConfigId(embedRes.data.config_id);
    } catch (err: any) {
      console.error('Error fetching Meta config:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConfig();

    // Pre-load Facebook SDK on component mount so popups open instantaneously without browser blocking
    if (!(window as any).FB) {
      const script = document.createElement('script');
      script.src = 'https://connect.facebook.net/en_US/sdk.js';
      script.async = true;
      script.defer = true;
      script.crossOrigin = 'anonymous';
      document.body.appendChild(script);
    }
  }, []);

  // Launch Official Meta WhatsApp Embedded Signup Popup
  const handleLaunchEmbeddedSignup = () => {
    if (!embeddedConfig?.configured) {
      setShowEmbeddedSetup(true);
      return;
    }

    setConnectingEmbedded(true);
    setError(null);

    const initAndLogin = () => {
      try {
        const FB = (window as any).FB;
        if (!FB) {
          setError('Facebook SDK failed to load. Please check your internet connection or ad-blocker.');
          setConnectingEmbedded(false);
          return;
        }

        FB.init({
          appId: embeddedConfig.app_id,
          autoLogAppEvents: true,
          xfbml: true,
          version: embeddedConfig.version || 'v21.0'
        });

        // Listen for Meta session messages (WABA ID & Phone Number ID)
        let capturedSessionData: { phone_number_id?: string; waba_id?: string } = {};

        const messageHandler = (event: MessageEvent) => {
          if (!event.origin.includes('facebook.com')) {
            return;
          }
          try {
            const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
            console.log('[Meta Embedded postMessage]', event.origin, data);
            if (data?.type === 'WA_EMBEDDED_SIGNUP') {
              if (data.event === 'FINISH' || data.event === 'SUCCESS') {
                capturedSessionData = {
                  phone_number_id: data.data?.phone_number_id || data.phone_number_id,
                  waba_id: data.data?.waba_id || data.waba_id
                };
                console.log('[Meta Embedded capturedSessionData]', capturedSessionData);
              } else if (data.event === 'CANCEL') {
                setConnectingEmbedded(false);
              }
            }
          } catch {
            // Ignore non-json messages
          }
        };

        window.addEventListener('message', messageHandler);

        // Open official Meta Login for Business dialog with Coexistence Mode (SMB Onboarding)
        FB.login((response: any) => {
          // Wait 600ms to allow Meta's popup window to dispatch the session data message
          setTimeout(() => {
            window.removeEventListener('message', messageHandler);

            if (response.authResponse?.code) {
              const code = response.authResponse.code;
              console.log('[Meta Login Code Captured]', code, 'SessionData:', capturedSessionData);
              api.post('/meta/embedded-exchange', {
                code,
                phone_number_id: capturedSessionData.phone_number_id,
                waba_id: capturedSessionData.waba_id
              }).then(async () => {
                await fetchConfig();
                if (onStatusChanged) onStatusChanged();
              }).catch(err => {
                setError(err.response?.data?.error || err.message || 'Meta Embedded Signup verification failed');
              }).finally(() => {
                setConnectingEmbedded(false);
              });
            } else {
              setConnectingEmbedded(false);
              if (response.status !== 'unknown') {
                setError('Facebook authorization was cancelled or not granted.');
              }
            }
          }, 600);
        }, {
          config_id: embeddedConfig.config_id,
          response_type: 'code',
          override_default_response_type: true,
          extras: {
            featureType: 'whatsapp_business_app_onboarding', // CRITICAL: Enables Coexistence (App + API on same number)
            sessionInfoVersion: '3',                         // Version 3 provides granular WABA & Phone IDs
            version: 'v4',                                   // Embedded Signup v4
            setup: {}
          }
        });
      } catch (err: any) {
        setError(err.message || 'Failed to initialize Meta Login');
        setConnectingEmbedded(false);
      }
    };

    if (!(window as any).FB) {
      const script = document.createElement('script');
      script.src = 'https://connect.facebook.net/en_US/sdk.js';
      script.async = true;
      script.defer = true;
      script.crossOrigin = 'anonymous';
      script.onload = () => initAndLogin();
      script.onerror = () => {
        setError('Failed to load Facebook SDK. Please check your connection or disable ad-blocker.');
        setConnectingEmbedded(false);
      };
      document.body.appendChild(script);
    } else {
      initAndLogin();
    }
  };

  // Save Embedded Setup parameters directly from UI
  const handleSaveQuickSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickAppId.trim() || !quickAppSecret.trim() || !quickConfigId.trim()) {
      setError('Please fill Meta App ID, App Secret, and Embedded Config ID.');
      return;
    }

    setSavingQuickConfig(true);
    setError(null);
    try {
      await api.put('/system/config', {
        META_APP_ID: quickAppId.trim(),
        META_APP_SECRET: quickAppSecret.trim(),
        META_CONFIG_ID: quickConfigId.trim()
      });

      setEmbeddedConfig({
        configured: true,
        app_id: quickAppId.trim(),
        config_id: quickConfigId.trim(),
        version: 'v21.0'
      });
      setShowEmbeddedSetup(false);
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Failed to save Meta Embedded configuration');
    } finally {
      setSavingQuickConfig(false);
    }
  };

  // Manual Form Submission
  const handleManualSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneId.trim() || !token.trim()) {
      setError('Phone Number ID and Permanent Access Token are required.');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      await api.post('/meta/config', {
        phone_number_id: phoneId.trim(),
        access_token: token.trim(),
        waba_id: wabaId.trim() || undefined,
        sender_number: senderNumber.trim() || undefined
      });

      await fetchConfig();
      if (onStatusChanged) onStatusChanged();
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Verification failed');
    } finally {
      setSaving(false);
    }
  };

  const handleDisconnect = async () => {
    if (!window.confirm('Are you sure you want to disconnect Meta Cloud API? Messaging will be paused until reconnected.')) return;
    try {
      await api.post('/meta/disconnect');
      await fetchConfig();
      if (onStatusChanged) onStatusChanged();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to disconnect');
    }
  };

  if (loading) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: 30 }}>
        <Loader2 size={24} className="wa-spin" style={{ color: 'var(--accent-green)', margin: '0 auto' }} />
        <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: 8 }}>Checking Meta connection...</div>
      </div>
    );
  }

  const isConnected = config?.status === 'connected';

  return (
    <div className="card">
      {isConnected ? (
        /* ─── CONNECTED STATE: ENTERPRISE HUB WITH HEALTH, BILLING & VERIFICATION ─── */
        <div>
          {/* Top Status Banner */}
          <div style={{
            background: 'linear-gradient(135deg, rgba(5,150,105,0.06) 0%, rgba(16,185,129,0.02) 100%)',
            border: '1.5px solid #a7f3d0',
            borderRadius: 16,
            padding: '16px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 16
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 4px 10px rgba(5,150,105,0.25)',
                flexShrink: 0
              }}>
                <CheckCircle2 size={24} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.98rem', fontWeight: 800, color: '#0f172a' }}>
                    {config.verified_name || 'Official WhatsApp Business'}
                  </span>
                  <span className="badge badge-green" style={{ fontSize: '0.7rem' }}>
                    META CONNECTED
                  </span>
                </div>
                <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 3, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                  <span>Sender: <strong style={{ color: '#0f172a' }}>{config.sender_number || 'Official Route'}</strong></span>
                  <span>Phone ID: <code style={{ fontFamily: 'var(--font-mono)', color: '#0f172a' }}>{config.phone_number_id}</code></span>
                  {config.waba_id && <span>WABA ID: <code style={{ fontFamily: 'var(--font-mono)', color: '#0f172a' }}>{config.waba_id}</code></span>}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                onClick={fetchHealth}
                disabled={loadingHealth}
                className="btn btn-secondary"
                title="Refresh Live Meta Account Health"
                style={{ padding: '7px 12px', fontSize: '0.78rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <RefreshCw size={13} className={loadingHealth ? 'wa-spin' : ''} />
                <span>{loadingHealth ? 'Checking...' : 'Refresh Status'}</span>
              </button>

              <button
                type="button"
                onClick={handleDisconnect}
                className="btn btn-secondary"
                style={{ padding: '7px 14px', fontSize: '0.78rem', color: '#64748b' }}
              >
                <Unlink size={13} />
                <span>Reconfigure</span>
              </button>
            </div>
          </div>

          {/* 3-Column Enterprise Action Hub: Quality, Billing, Verification */}
          <div style={{
            marginTop: 14,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: 12
          }}>
            {/* Card 1: Live Quality & Health */}
            <div style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 14,
              padding: '14px 16px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between'
            }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: '0.84rem', color: '#0f172a' }}>
                    <Activity size={16} style={{ color: '#059669' }} />
                    <span>Account Quality</span>
                  </div>
                  <span style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: 6,
                    background: healthData?.phone?.quality_rating === 'RED' ? '#fee2e2' : '#dcfce7',
                    color: healthData?.phone?.quality_rating === 'RED' ? '#991b1b' : '#166534'
                  }}>
                    {healthData?.phone?.quality_rating === 'GREEN' ? '🟢 HIGH QUALITY' :
                      healthData?.phone?.quality_rating === 'YELLOW' ? '🟡 MEDIUM' :
                        healthData?.phone?.quality_rating === 'RED' ? '🔴 LOW' : '🟢 OPERATIONAL'}
                  </span>
                </div>
                <p style={{ fontSize: '0.74rem', color: '#64748b', lineHeight: 1.45, margin: 0 }}>
                  High-speed direct route via Meta Cloud API. No ban risk, zero third-party delays.
                </p>
              </div>
              <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.72rem', color: '#64748b' }}>
                <span>Route Speed:</span>
                <strong style={{ color: '#0f172a' }}>⚡ Direct High-Throughput</strong>
              </div>
            </div>

            {/* Card 2: Meta Payment & Billing */}
            <div style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 14,
              padding: '14px 16px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between'
            }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: '0.84rem', color: '#0f172a' }}>
                    <CreditCard size={16} style={{ color: '#0284c7' }} />
                    <span>Meta Direct Billing</span>
                  </div>
                  <span style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: 6,
                    background: '#e0f2fe',
                    color: '#0369a1'
                  }}>
                    CREDIT CARD
                  </span>
                </div>
                <p style={{ fontSize: '0.74rem', color: '#64748b', lineHeight: 1.45, margin: 0 }}>
                  Add or manage your payment method directly with Meta for official per-message conversation rates.
                </p>
              </div>
              <a
                href={healthData?.direct_links?.billing || `https://business.facebook.com/billing_hub/payment_methods${config.waba_id ? `?asset_id=${config.waba_id}` : ''}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  marginTop: 12,
                  padding: '7px 12px',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  borderRadius: 8,
                  background: '#0284c7',
                  color: '#ffffff',
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6
                }}
              >
                <CreditCard size={13} />
                <span>Add / Manage Payment Card</span>
                <ExternalLink size={11} />
              </a>
            </div>

            {/* Card 3: Messaging Quota & Business Verification */}
            <div style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 14,
              padding: '14px 16px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between'
            }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: '0.84rem', color: '#0f172a' }}>
                    <Building2 size={16} style={{ color: '#7c3aed' }} />
                    <span>Daily Quota & Verification</span>
                  </div>
                  <span style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: 6,
                    background: healthData?.business_verification_status === 'verified' ? '#dcfce7' : '#ede9fe',
                    color: healthData?.business_verification_status === 'verified' ? '#166534' : '#6d28d9'
                  }}>
                    {(healthData?.messaging_tier || 'TIER_250').replace('_', ' ')} • {
                      healthData?.business_verification_status === 'verified' ? 'VERIFIED' :
                      healthData?.business_verification_status === 'pending_submission' || healthData?.business_verification_status === 'in_review' ? 'IN REVIEW' :
                      'UNVERIFIED'
                    }
                  </span>
                </div>
                <p style={{ fontSize: '0.74rem', color: '#64748b', lineHeight: 1.45, margin: 0 }}>
                  Limit: <strong>{healthData?.tier_limit_label || '250 Unique Contacts / 24 Hours'}</strong>.{' '}
                  {healthData?.business_verification_status === 'verified'
                    ? 'Business Verification is approved on Meta.'
                    : 'Verify business in Meta Security Center to unlock 1,000+ or Unlimited daily volume.'}
                </p>
              </div>
              <a
                href={healthData?.direct_links?.verification || "https://business.facebook.com/settings/security"}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  marginTop: 12,
                  padding: '7px 12px',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  borderRadius: 8,
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  color: '#334155',
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6
                }}
              >
                <Building2 size={13} style={{ color: '#7c3aed' }} />
                <span>Upgrade Limit (Verify Business)</span>
                <ExternalLink size={11} />
              </a>
            </div>
          </div>
        </div>
      ) : (
        /* ─── DISCONNECTED STATE: MODERN 1-CLICK POPUP OR MANUAL KEYS ───────── */
        <div>
          {/* Header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background: 'linear-gradient(135deg, #1877f2 0%, #0c63e4 100%)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 4px 10px rgba(24, 119, 242, 0.25)'
              }}>
                <ShieldCheck size={22} />
              </div>
              <div>
                <h3 style={{ fontSize: '0.98rem', fontWeight: 800, color: '#0f172a' }}>
                  Connect WhatsApp Business Cloud API
                </h3>
                <p style={{ fontSize: '0.74rem', color: '#64748b' }}>
                  Official Meta Direct Route &bull; High-speed delivery &bull; Zero ban risk
                </p>
              </div>
            </div>

            {/* Mode Switcher Tabs */}
            <div style={{
              display: 'inline-flex',
              background: '#f1f5f9',
              borderRadius: 10,
              padding: 3,
              gap: 4
            }}>
              <button
                type="button"
                onClick={() => setConnectTab('embedded')}
                style={{
                  border: 'none',
                  background: connectTab === 'embedded' ? '#ffffff' : 'transparent',
                  color: connectTab === 'embedded' ? '#0f172a' : '#64748b',
                  fontWeight: connectTab === 'embedded' ? 700 : 500,
                  fontSize: '0.76rem',
                  padding: '6px 12px',
                  borderRadius: 8,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  boxShadow: connectTab === 'embedded' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                <Zap size={13} style={{ color: connectTab === 'embedded' ? '#1877f2' : 'inherit' }} />
                <span>1-Click Meta Login</span>
                <span style={{ fontSize: '0.65rem', background: '#e0f2fe', color: '#0369a1', padding: '1px 5px', borderRadius: 6, fontWeight: 700 }}>
                  Recommended
                </span>
              </button>

              <button
                type="button"
                onClick={() => setConnectTab('manual')}
                style={{
                  border: 'none',
                  background: connectTab === 'manual' ? '#ffffff' : 'transparent',
                  color: connectTab === 'manual' ? '#0f172a' : '#64748b',
                  fontWeight: connectTab === 'manual' ? 700 : 500,
                  fontSize: '0.76rem',
                  padding: '6px 12px',
                  borderRadius: 8,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  boxShadow: connectTab === 'manual' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                <Key size={13} style={{ color: connectTab === 'manual' ? '#059669' : 'inherit' }} />
                <span>Manual API Keys</span>
              </button>
            </div>
          </div>

          {error && (
            <div style={{
              background: 'var(--accent-red-light)',
              border: '1px solid var(--accent-red-border)',
              borderRadius: 10,
              padding: '10px 14px',
              color: 'var(--accent-red)',
              fontSize: '0.8rem',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginBottom: 16
            }}>
              <AlertCircle size={16} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════ */}
          {/* TAB 1: 1-CLICK EMBEDDED SIGNUP (POPUP FLOW)                         */}
          {/* ═══════════════════════════════════════════════════════════════════ */}
          {connectTab === 'embedded' && (
            <div style={{
              background: 'linear-gradient(135deg, rgba(24,119,242,0.03) 0%, rgba(59,130,246,0.01) 100%)',
              border: '1px solid #dbeafe',
              borderRadius: 14,
              padding: '24px 20px',
              textAlign: 'center'
            }}>
              <div style={{
                width: 52,
                height: 52,
                borderRadius: 16,
                background: '#1877f2',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 12px',
                boxShadow: '0 8px 16px -2px rgba(24,119,242,0.35)'
              }}>
                <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                </svg>
              </div>

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#dcfce7', color: '#15803d', padding: '4px 10px', borderRadius: 20, fontSize: '0.72rem', fontWeight: 700, marginBottom: 8 }}>
                <span>✨ Dual-Mode (Coexistence Active)</span>
              </div>
              <h4 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', marginBottom: 4 }}>
                Connect WhatsApp Business in Coexistence Mode
              </h4>
              <p style={{ fontSize: '0.8rem', color: '#64748b', maxWidth: 540, margin: '0 auto 20px', lineHeight: 1.5 }}>
                Use your active number on <strong>both the WhatsApp Business Mobile App and this Cloud API platform simultaneously</strong>. Login with Facebook, select your business, verify OTP, and you are ready!
              </p>

              {/* Steps pills */}
              <div style={{
                display: 'flex',
                justifyContent: 'center',
                gap: 16,
                flexWrap: 'wrap',
                marginBottom: 24,
                fontSize: '0.74rem',
                color: '#475569'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#ffffff', padding: '6px 12px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <span style={{ width: 18, height: 18, borderRadius: '50%', background: '#1877f2', color: '#ffffff', fontSize: '0.65rem', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>1</span>
                  <span>Login with Facebook</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#ffffff', padding: '6px 12px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <span style={{ width: 18, height: 18, borderRadius: '50%', background: '#1877f2', color: '#ffffff', fontSize: '0.65rem', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>2</span>
                  <span>Select Business Profile</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#ffffff', padding: '6px 12px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <span style={{ width: 18, height: 18, borderRadius: '50%', background: '#1877f2', color: '#ffffff', fontSize: '0.65rem', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>3</span>
                  <span>Verify Phone OTP &bull; Done</span>
                </div>
              </div>

              {/* Launch Button */}
              <button
                type="button"
                onClick={handleLaunchEmbeddedSignup}
                disabled={connectingEmbedded}
                style={{
                  background: 'linear-gradient(135deg, #1877f2 0%, #0d6efd 100%)',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 12,
                  padding: '12px 28px',
                  fontSize: '0.92rem',
                  fontWeight: 700,
                  cursor: connectingEmbedded ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  boxShadow: '0 8px 18px -4px rgba(24, 119, 242, 0.45)',
                  transition: 'all 0.15s ease'
                }}
              >
                {connectingEmbedded ? (
                  <>
                    <Loader2 size={18} className="wa-spin" />
                    <span>Connecting with Meta Dialog...</span>
                  </>
                ) : (
                  <>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                    </svg>
                    <span>Connect WhatsApp with Facebook</span>
                  </>
                )}
              </button>

              {/* Embedded Setup Notice / Quick Toggle */}
              <div style={{ marginTop: 18 }}>
                <button
                  type="button"
                  onClick={() => setShowEmbeddedSetup(!showEmbeddedSetup)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#64748b',
                    fontSize: '0.74rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5
                  }}
                >
                  <Settings size={12} />
                  <span>
                    {embeddedConfig?.configured
                      ? 'Meta App Configured (Click to adjust App ID / Config ID)'
                      : 'Developer Note: Configure Meta App ID & Config ID'}
                  </span>
                  {showEmbeddedSetup ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>

                {showEmbeddedSetup && (
                  <form
                    onSubmit={handleSaveQuickSetup}
                    style={{
                      marginTop: 14,
                      padding: 16,
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderRadius: 12,
                      textAlign: 'left',
                      maxWidth: 480,
                      margin: '14px auto 0'
                    }}
                  >
                    <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a', marginBottom: 2 }}>
                      Configure Meta Embedded App Credentials
                    </div>
                    <div style={{ fontSize: '0.72rem', color: '#64748b', marginBottom: 12 }}>
                      Create an App on <a href="https://developers.facebook.com" target="_blank" rel="noreferrer" style={{ color: '#1877f2', fontWeight: 600 }}>developers.facebook.com</a> with WhatsApp &gt; Embedded Signup.
                    </div>

                    <div className="form-group" style={{ marginBottom: 10 }}>
                      <label className="form-label" style={{ fontSize: '0.72rem' }}>Meta App ID *</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. 1448423793836876"
                        value={quickAppId}
                        onChange={(e) => setQuickAppId(e.target.value)}
                        required
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 10 }}>
                      <label className="form-label" style={{ fontSize: '0.72rem' }}>Meta App Secret (Server-side exchange) *</label>
                      <input
                        type="password"
                        className="form-control"
                        placeholder="e.g. 8f9b4c2..."
                        value={quickAppSecret}
                        onChange={(e) => setQuickAppSecret(e.target.value)}
                        required
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 14 }}>
                      <label className="form-label" style={{ fontSize: '0.72rem' }}>WhatsApp Embedded Config ID *</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="From App Dashboard > WhatsApp > Embedded Signup"
                        value={quickConfigId}
                        onChange={(e) => setQuickConfigId(e.target.value)}
                        required
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={savingQuickConfig}
                      className="btn btn-blue"
                      style={{ width: '100%', padding: 8, fontSize: '0.78rem' }}
                    >
                      {savingQuickConfig ? 'Saving Configuration...' : 'Save Meta App Setup'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════ */}
          {/* TAB 2: MANUAL API CREDENTIALS (ADVANCED / SELF-HOSTED)              */}
          {/* ═══════════════════════════════════════════════════════════════════ */}
          {connectTab === 'manual' && (
            <form onSubmit={handleManualSave}>
              <div style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 10,
                padding: '10px 14px',
                fontSize: '0.74rem',
                color: '#64748b',
                marginBottom: 14
              }}>
                Use this manual method if you already have a System User Permanent Token and Phone Number ID from developers.facebook.com.
              </div>

              <div className="form-group">
                <label className="form-label">Phone Number ID *</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. 1268252059715974"
                  value={phoneId}
                  onChange={(e) => setPhoneId(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">System User Permanent Access Token *</label>
                <input
                  type="password"
                  className="form-control"
                  placeholder="EAAG... (Meta System User Token)"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">WhatsApp Business Account ID (WABA ID)</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. 1448423793836876"
                  value={wabaId}
                  onChange={(e) => setWabaId(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Display Phone Number (Optional)</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. +91 72483 49941"
                  value={senderNumber}
                  onChange={(e) => setSenderNumber(e.target.value)}
                />
              </div>

              <button
                type="submit"
                className="btn btn-blue"
                style={{ width: '100%', padding: '10px', fontSize: '0.84rem' }}
                disabled={saving}
              >
                {saving ? (
                  <>
                    <Loader2 size={16} className="wa-spin" />
                    <span>Verifying with Meta Graph API...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={16} />
                    <span>Verify &amp; Connect Official API</span>
                  </>
                )}
              </button>

              {/* Guide Helper */}
              <div style={{ marginTop: 12, textAlign: 'center' }}>
                <button
                  type="button"
                  onClick={() => setShowGuide(!showGuide)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--accent-blue)',
                    fontSize: '0.74rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4
                  }}
                >
                  <HelpCircle size={12} />
                  <span>{showGuide ? 'Hide Meta Setup Guide' : 'Where do I get these credentials?'}</span>
                </button>

                {showGuide && (
                  <div style={{
                    marginTop: 8,
                    padding: 10,
                    background: '#f8fafc',
                    border: '1px dashed #cbd5e1',
                    borderRadius: 8,
                    textAlign: 'left',
                    fontSize: '0.74rem',
                    color: '#475569',
                    lineHeight: 1.5
                  }}>
                    1. Go to <a href="https://developers.facebook.com" target="_blank" rel="noreferrer" style={{ color: 'var(--accent-blue)' }}>developers.facebook.com</a> &gt; Your App.<br />
                    2. Open WhatsApp &gt; <strong>API Setup</strong>.<br />
                    3. Copy your <strong>Phone Number ID</strong> and <strong>WhatsApp Business Account ID</strong>.<br />
                    4. In Meta Business Settings &gt; System Users &gt; Generate a <strong>Permanent Token</strong> with <code>whatsapp_business_messaging</code> permission.
                  </div>
                )}
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
