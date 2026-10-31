import React, { useState, useEffect } from 'react';
import { ShieldCheck, CheckCircle2, Sparkles, Loader2, Unlink, HelpCircle } from 'lucide-react';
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

  // Form Inputs
  const [phoneId, setPhoneId] = useState('');
  const [token, setToken] = useState('');
  const [wabaId, setWabaId] = useState('');
  const [senderNumber, setSenderNumber] = useState('');

  const fetchConfig = async () => {
    setLoading(true);
    try {
      const res = await api.get('/meta/config');
      setConfig(res.data?.config);
      if (res.data?.config) {
        setPhoneId(res.data.config.phone_number_id || '');
        setWabaId(res.data.config.waba_id || '');
        setSenderNumber(res.data.config.sender_number || '');
      }
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConfig();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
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
    if (!window.confirm('Are you sure you want to disconnect Meta Cloud API?')) return;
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
        /* CONNECTED STATE - SLEEK ENTERPRISE BAR */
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
                  META VERIFIED
                </span>
              </div>
              <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 3, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                <span>Sender: <strong style={{ color: '#0f172a' }}>{config.sender_number || 'Official Route'}</strong></span>
                <span>Phone ID: <code style={{ fontFamily: 'var(--font-mono)', color: '#0f172a' }}>{config.phone_number_id}</code></span>
                {config.waba_id && <span>WABA ID: <code style={{ fontFamily: 'var(--font-mono)', color: '#0f172a' }}>{config.waba_id}</code></span>}
              </div>
            </div>
          </div>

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
      ) : (
        /* DISCONNECTED STATE */
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <div style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: 'var(--accent-blue-light)',
              color: 'var(--accent-blue)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <ShieldCheck size={20} />
            </div>
            <div>
              <h3 style={{ fontSize: '0.95rem', fontWeight: 800, color: '#0f172a' }}>
                Connect Meta WhatsApp Cloud API
              </h3>
              <p style={{ fontSize: '0.74rem', color: '#64748b' }}>
                Direct official API connection &bull; Zero ban risk
              </p>
            </div>
          </div>

          {error && (
            <div style={{
              background: 'var(--accent-red-light)',
              border: '1px solid var(--accent-red-border)',
              borderRadius: 8,
              padding: '8px 12px',
              color: 'var(--accent-red)',
              fontSize: '0.78rem',
              marginBottom: 12
            }}>
              {error}
            </div>
          )}

          <form onSubmit={handleSave}>
            <div className="form-group">
              <label className="form-label">Phone Number ID *</label>
              <input
                type="text"
                className="form-control"
                placeholder="e.g. 102938475610293"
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
                placeholder="e.g. 987654321098765 (Required for live templates)"
                value={wabaId}
                onChange={(e) => setWabaId(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Display Phone Number (Optional)</label>
              <input
                type="text"
                className="form-control"
                placeholder="e.g. +91 98765 43210"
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
                  <span>Verify & Connect Official API</span>
                </>
              )}
            </button>
          </form>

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
        </div>
      )}
    </div>
  );
};

