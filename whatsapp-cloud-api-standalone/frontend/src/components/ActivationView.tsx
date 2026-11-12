import React, { useState } from 'react';
import { ShieldCheck, Loader2, AlertCircle, ArrowRight, MessageSquare, LogIn } from 'lucide-react';
import api from '../services/api';

interface ActivationViewProps {
  onActivated: (token: string, user: any, license: any) => void;
  onGoToLogin?: () => void;
}

export const ActivationView: React.FC<ActivationViewProps> = ({ onActivated, onGoToLogin }) => {
  const [licenseId, setLicenseId] = useState('');
  const [licenseKey, setLicenseKey] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!licenseId.trim() || !licenseKey.trim()) {
      setError('Please enter both License ID and License Key provided by Super Admin.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await api.post('/activation/activate', {
        license_id: licenseId.trim(),
        license_key: licenseKey.trim(),
        password: password.trim() || undefined
      });

      if (res.data?.token) {
        localStorage.setItem('wa_cloud_token', res.data.token);
        localStorage.setItem('wa_cloud_user', JSON.stringify(res.data.user));
        onActivated(res.data.token, res.data.user, res.data.license);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Activation failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'radial-gradient(ellipse at 50% -20%, #e0f2fe 0%, #f0fdf4 40%, #f8fafc 100%)',
      padding: '24px 16px'
    }}>
      <div style={{
        maxWidth: 480,
        width: '100%',
        background: '#ffffff',
        borderRadius: 24,
        padding: '36px 32px',
        boxShadow: '0 20px 45px -10px rgba(15, 23, 42, 0.12), 0 8px 18px -4px rgba(15, 23, 42, 0.04)',
        border: '1px solid #e2e8f0'
      }}>
        {/* Top Navigation Back to Login if already activated */}
        {onGoToLogin && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
            <button
              type="button"
              onClick={onGoToLogin}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--accent-blue)',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '4px 8px',
                borderRadius: 8
              }}
            >
              <LogIn size={15} />
              <span>Back to Sign In &rarr;</span>
            </button>
          </div>
        )}

        <div style={{ textAlign: 'center', marginBottom: 26 }}>
          <div style={{
            width: 58,
            height: 58,
            borderRadius: 18,
            background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 14px',
            boxShadow: '0 10px 20px -4px rgba(5, 150, 105, 0.35)'
          }}>
            <ShieldCheck size={32} />
          </div>
          <h2 style={{ fontSize: '1.45rem', fontWeight: 800, color: '#0f172a', letterSpacing: '-0.025em' }}>
            Enterprise License Activation
          </h2>
          <p style={{ fontSize: '0.84rem', color: '#64748b', marginTop: 4 }}>
            Enter your WhatsApp Business SMS License Key to unlock the platform.
          </p>
        </div>

        {error && (
          <div style={{
            background: 'var(--accent-red-light)',
            border: '1px solid var(--accent-red-border)',
            borderRadius: 12,
            padding: '11px 14px',
            color: 'var(--accent-red)',
            fontSize: '0.82rem',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            marginBottom: 20
          }}>
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleActivate}>
          <div className="form-group">
            <label className="form-label">Enterprise License ID *</label>
            <input
              type="text"
              className="form-control"
              placeholder="e.g. 02889e07-cc1a-4ef5-8f72-2834bf47b27a"
              value={licenseId}
              onChange={(e) => setLicenseId(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">Signed License Key (RS256 Token) *</label>
            <textarea
              className="form-control"
              placeholder="Paste the full cryptographic license key token..."
              rows={3}
              style={{ resize: 'none', fontFamily: 'monospace', fontSize: '0.78rem' }}
              value={licenseKey}
              onChange={(e) => setLicenseKey(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">Create Administrator Password *</label>
            <input
              type="password"
              className="form-control"
              placeholder="Create your administrator password (min 6 characters)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
            />
            <span style={{ fontSize: '0.74rem', color: '#64748b', display: 'block', marginTop: 4 }}>
              This password will be used to sign in to your WhatsApp Business SMS dashboard.
            </span>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', padding: '12px', marginTop: 8, fontSize: '0.92rem', fontWeight: 700 }}
            disabled={loading}
          >
            {loading ? (
              <>
                <Loader2 size={18} className="wa-spin" />
                <span>Verifying Enterprise License...</span>
              </>
            ) : (
              <>
                <span>Activate & Access Platform</span>
                <ArrowRight size={18} />
              </>
            )}
          </button>
        </form>

        {onGoToLogin && (
          <div style={{ marginTop: 20, textAlign: 'center' }}>
            <button
              type="button"
              onClick={onGoToLogin}
              style={{
                background: 'none',
                border: 'none',
                color: '#64748b',
                fontSize: '0.82rem',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5
              }}
            >
              <span>Already have an active account?</span>
              <strong style={{ color: 'var(--accent-blue)' }}>Sign In</strong>
            </button>
          </div>
        )}

        <div style={{
          marginTop: 24,
          paddingTop: 18,
          borderTop: '1px solid #f1f5f9',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          fontSize: '0.75rem',
          color: '#94a3b8'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <MessageSquare size={14} />
            <span>WhatsApp Business SMS &bull; Meta Official Cloud API</span>
          </div>
          <div>
            © {new Date().getFullYear()} <strong style={{ color: '#64748b' }}>Logic First Technologies</strong>
          </div>
        </div>
      </div>
    </div>
  );
};
