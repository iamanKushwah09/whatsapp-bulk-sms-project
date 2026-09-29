import React, { useState } from 'react';
import axios from 'axios';
import {
  ShieldAlert, RefreshCw, KeyRound, LogOut, Loader2, CheckCircle2,
  AlertCircle, X, Shield, Lock, ExternalLink
} from 'lucide-react';

const VENDOR_URL = (import.meta.env.VITE_VENDOR_URL || import.meta.env.VITE_API_URL || 'http://localhost:5001').replace(/\/+$/, '');

interface LicenseBlockedViewProps {
  licenseStatus?: string;
  licenseId?: string;
  errorMessage?: string;
  role?: 'admin' | 'user';
  onStatusRefreshed?: () => void;
  onLogout?: () => void;
}

export const LicenseBlockedView: React.FC<LicenseBlockedViewProps> = ({
  licenseStatus = 'revoked',
  licenseId,
  errorMessage,
  role = 'admin',
  onStatusRefreshed,
  onLogout
}) => {
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);

  // Modal new license inputs
  const [newLicenseId, setNewLicenseId] = useState(licenseId || '');
  const [newLicenseKey, setNewLicenseKey] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [isActivating, setIsActivating] = useState(false);
  const [activationError, setActivationError] = useState('');
  const [activationSuccess, setActivationSuccess] = useState('');

  const cleanStatus = (licenseStatus || 'revoked').toLowerCase();
  const isRevoked = cleanStatus === 'revoked';
  const isSuspended = cleanStatus === 'suspended';
  const isExpired = cleanStatus === 'expired';

  const statusTitle = isRevoked
    ? 'License Revoked by Super Admin'
    : isSuspended
    ? 'License Suspended by Super Admin'
    : isExpired
    ? 'License Subscription Expired'
    : 'License Verification Required';

  const statusDescription = isRevoked
    ? 'The cryptographic license key assigned to this instance has been revoked by the Super Administrator. All WhatsApp messaging, user provisioning, and queue services have been locked.'
    : isSuspended
    ? 'This instance has been temporarily suspended by the Super Administrator. Please contact your platform provider to reactivate your messaging quota.'
    : isExpired
    ? 'The validity period for this deployment license has expired. Please upgrade or renew your license to resume service.'
    : 'Your deployment license could not be validated with the central license authority.';

  // Trigger immediate phone-home sync with Super Admin
  const handleSyncStatus = async () => {
    setIsSyncing(true);
    setSyncMsg(null);
    try {
      const res = await axios.post(`${VENDOR_URL}/admin/status/sync`);
      if (res.data?.valid) {
        setSyncMsg({ text: '🎉 License is active and verified! Unlocking dashboard...', type: 'success' });
        setTimeout(() => {
          if (onStatusRefreshed) onStatusRefreshed();
          else window.location.reload();
        }, 1200);
      } else {
        const currStatus = res.data?.status || 'revoked';
        setSyncMsg({
          text: `⚠️ Central server confirms license is still ${currStatus.toUpperCase()}.`,
          type: 'error'
        });
      }
    } catch (err: any) {
      setSyncMsg({
        text: err.response?.data?.error || 'Failed to communicate with license server.',
        type: 'error'
      });
    } finally {
      setIsSyncing(false);
    }
  };

  // Submit new license credentials
  const handleActivateNewLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLicenseId.trim() || !newLicenseKey.trim()) {
      setActivationError('Please provide both License ID and Signed License Token');
      return;
    }

    setIsActivating(true);
    setActivationError('');
    setActivationSuccess('');

    try {
      const res = await axios.post(`${VENDOR_URL}/admin/activate`, {
        license_id: newLicenseId.trim(),
        license_key: newLicenseKey.trim(),
        admin_password: adminPassword || 'Admin@123456'
      });

      setActivationSuccess('✅ New license activated successfully! Restoring full access...');
      if (res.data?.token) {
        localStorage.setItem('vendor_admin_token', res.data.token);
      }

      setTimeout(() => {
        setIsUpdateModalOpen(false);
        if (onStatusRefreshed) onStatusRefreshed();
        else window.location.reload();
      }, 1500);
    } catch (err: any) {
      setActivationError(err.response?.data?.error || 'License activation failed. Verify token signature.');
    } finally {
      setIsActivating(false);
    }
  };

  const handleSignOut = () => {
    localStorage.removeItem('vendor_admin_token');
    localStorage.removeItem('vendor_user_token');
    localStorage.removeItem('vendor_user_email');
    localStorage.removeItem('vendor_user_name');
    if (onLogout) {
      onLogout();
    } else {
      window.location.reload();
    }
  };

  return (
    <div style={{
      minHeight: '75vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '2rem 1rem'
    }}>
      <div style={{
        maxWidth: 680,
        width: '100%',
        background: '#ffffff',
        borderRadius: 24,
        border: `2px solid ${isRevoked ? 'rgba(239, 68, 68, 0.4)' : 'rgba(245, 158, 11, 0.4)'}`,
        boxShadow: `0 25px 50px -12px ${isRevoked ? 'rgba(239, 68, 68, 0.18)' : 'rgba(245, 158, 11, 0.18)'}, 0 0 0 1px rgba(0,0,0,0.04)`,
        overflow: 'hidden',
        animation: 'fadeIn 0.3s ease-in-out'
      }}>

        {/* ─── Top Banner Strip ─── */}
        <div style={{
          background: isRevoked
            ? 'linear-gradient(135deg, #dc2626 0%, #991b1b 100%)'
            : isSuspended
            ? 'linear-gradient(135deg, #d97706 0%, #92400e 100%)'
            : 'linear-gradient(135deg, #ea580c 0%, #9a3412 100%)',
          padding: '2.25rem 2rem',
          textAlign: 'center',
          color: '#ffffff',
          position: 'relative'
        }}>
          <div style={{
            width: 72,
            height: 72,
            borderRadius: '50%',
            background: 'rgba(255, 255, 255, 0.2)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 1.25rem',
            backdropFilter: 'blur(8px)',
            boxShadow: '0 8px 24px rgba(0,0,0,0.2)'
          }}>
            <ShieldAlert size={38} color="#ffffff" />
          </div>

          <div style={{
            display: 'inline-block',
            background: 'rgba(0, 0, 0, 0.25)',
            border: '1px solid rgba(255, 255, 255, 0.3)',
            padding: '4px 14px',
            borderRadius: 20,
            fontSize: '0.78rem',
            fontWeight: 800,
            letterSpacing: '1px',
            textTransform: 'uppercase',
            marginBottom: '0.75rem'
          }}>
            ⛔ {cleanStatus.toUpperCase()}
          </div>

          <h2 style={{ fontSize: '1.6rem', fontWeight: 800, margin: '0 0 8px 0', letterSpacing: '-0.5px' }}>
            {statusTitle}
          </h2>

          <p style={{ fontSize: '0.88rem', margin: 0, opacity: 0.95, lineHeight: 1.5, maxWidth: 520, marginLeft: 'auto', marginRight: 'auto' }}>
            {statusDescription}
          </p>
        </div>

        {/* ─── Body Details ─── */}
        <div style={{ padding: '2rem' }}>
          {/* Error / Notification Banner if any */}
          {errorMessage && (
            <div style={{
              background: 'rgba(239, 68, 68, 0.08)',
              border: '1px solid rgba(239, 68, 68, 0.25)',
              padding: '12px 16px',
              borderRadius: 12,
              color: '#b91c1c',
              fontSize: '0.85rem',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              marginBottom: 20
            }}>
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              <div>{errorMessage}</div>
            </div>
          )}

          {syncMsg && (
            <div style={{
              background: syncMsg.type === 'success' ? 'rgba(5, 150, 105, 0.1)' : 'rgba(239, 68, 68, 0.1)',
              border: `1px solid ${syncMsg.type === 'success' ? 'var(--accent-green)' : 'var(--accent-red)'}`,
              padding: '12px 16px',
              borderRadius: 12,
              color: syncMsg.type === 'success' ? 'var(--accent-green)' : 'var(--accent-red)',
              fontSize: '0.85rem',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              marginBottom: 20
            }}>
              {syncMsg.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
              <div>{syncMsg.text}</div>
            </div>
          )}

          {/* License Metadata Card */}
          <div style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: 14,
            padding: '16px 20px',
            marginBottom: '1.75rem'
          }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
              <div>
                <span style={{ fontSize: '0.74rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>
                  Deployment License ID
                </span>
                <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#0f172a', fontFamily: 'monospace', wordBreak: 'break-all', marginTop: 3 }}>
                  {licenseId || 'Instance License Configured'}
                </div>
              </div>

              <div>
                <span style={{ fontSize: '0.74rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>
                  Current Status
                </span>
                <div style={{
                  fontSize: '0.85rem',
                  fontWeight: 800,
                  color: isRevoked ? '#dc2626' : '#d97706',
                  textTransform: 'uppercase',
                  marginTop: 3
                }}>
                  ● {cleanStatus}
                </div>
              </div>
            </div>
          </div>

          {/* Action Button Row */}
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {role === 'admin' && (
              <>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setIsUpdateModalOpen(true);
                    setActivationError('');
                    setActivationSuccess('');
                  }}
                  style={{
                    flex: 1,
                    minWidth: 200,
                    justifyContent: 'center',
                    background: 'var(--accent-blue)',
                    padding: '12px 18px',
                    fontSize: '0.88rem'
                  }}
                >
                  <KeyRound size={16} /> Enter New License Key
                </button>

                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleSyncStatus}
                  disabled={isSyncing}
                  style={{
                    justifyContent: 'center',
                    padding: '12px 18px',
                    fontSize: '0.88rem'
                  }}
                  title="Check if Super Admin has reactivated this license"
                >
                  {isSyncing ? <Loader2 size={16} className="wa-spin" /> : <RefreshCw size={16} />}
                  <span>{isSyncing ? 'Verifying...' : 'Refresh Status'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleSignOut}
              style={{
                justifyContent: 'center',
                padding: '12px 18px',
                fontSize: '0.88rem',
                color: '#64748b'
              }}
            >
              <LogOut size={16} /> Sign Out
            </button>
          </div>
        </div>

      </div>

      {/* ─── ENTER NEW / UPGRADED LICENSE KEY MODAL ─── */}
      {isUpdateModalOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          background: 'rgba(0,0,0,0.85)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 99999,
          padding: 20
        }}>
          <div className="card" style={{ maxWidth: 540, width: '100%', margin: 0 }}>
            <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <KeyRound style={{ color: 'var(--accent-green)' }} size={22} />
                <span style={{ fontSize: '1.15rem' }}>Update / Replace License Key</span>
              </div>
              <button
                onClick={() => setIsUpdateModalOpen(false)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: '14px 0 16px 0' }}>
              Paste a freshly issued or upgraded License ID and RS256 token from your Super Admin to instantly unblock this instance.
            </p>

            {activationError && (
              <div style={{
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid var(--accent-red)',
                padding: '10px 14px',
                borderRadius: 8,
                color: 'var(--accent-red)',
                fontSize: '0.82rem',
                marginBottom: 14
              }}>
                {activationError}
              </div>
            )}

            {activationSuccess && (
              <div style={{
                background: 'rgba(5, 150, 105, 0.1)',
                border: '1px solid var(--accent-green)',
                padding: '10px 14px',
                borderRadius: 8,
                color: 'var(--accent-green)',
                fontSize: '0.82rem',
                marginBottom: 14
              }}>
                {activationSuccess}
              </div>
            )}

            <form onSubmit={handleActivateNewLicense}>
              <div className="form-group">
                <label>License ID (UUID)</label>
                <input
                  className="form-control"
                  placeholder="e.g. 123e4567-e89b-12d3-a456-426614174000"
                  value={newLicenseId}
                  onChange={e => setNewLicenseId(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label>Signed License Token (RS256 JWT)</label>
                <textarea
                  className="form-control"
                  rows={4}
                  placeholder="Paste raw signed license token string..."
                  value={newLicenseKey}
                  onChange={e => setNewLicenseKey(e.target.value)}
                  required
                  style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}
                />
              </div>

              <div className="form-group">
                <label>Reseller Admin Password (to confirm)</label>
                <input
                  className="form-control"
                  type="password"
                  value={adminPassword}
                  onChange={e => setAdminPassword(e.target.value)}
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsUpdateModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn"
                  style={{ background: 'var(--accent-green)' }}
                  disabled={isActivating}
                >
                  {isActivating ? <><Loader2 size={15} className="wa-spin" /> Verifying License...</> : 'Activate & Unblock Instance'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
