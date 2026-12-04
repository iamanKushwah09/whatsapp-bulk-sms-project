import React, { useState } from 'react';
import { ShieldCheck, RefreshCw, LogOut, MessageSquare, AlertTriangle, AlertOctagon, KeyRound, Loader2, CheckCircle2, AlertCircle, X, Settings } from 'lucide-react';
import api from '../services/api';
import { SystemSettingsModal } from './SystemSettingsModal';

interface NavbarProps {
  user: any;
  license: any;
  onRefreshLicense: () => void;
  onLogout: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ user, license, onRefreshLicense, onLogout }) => {
  const [syncing, setSyncing] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);

  // Change Password Modal State
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await api.post('/activation/sync');
      onRefreshLicense();
    } catch (e) {
      console.error(e);
    } finally {
      setSyncing(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldPassword || !newPassword) {
      setPasswordError('Please enter both current and new password.');
      return;
    }

    if (newPassword.length < 6) {
      setPasswordError('New password must be at least 6 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match. Please re-enter.');
      return;
    }

    setChangingPassword(true);
    setPasswordError(null);
    setPasswordSuccess(null);

    try {
      const res = await api.post('/auth/change-password', {
        old_password: oldPassword,
        new_password: newPassword
      });

      setPasswordSuccess(res.data?.message || 'Password changed successfully!');
      setTimeout(() => {
        setIsPasswordModalOpen(false);
        setOldPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setPasswordSuccess(null);
      }, 1500);
    } catch (err: any) {
      setPasswordError(err.response?.data?.error || err.message || 'Failed to change password.');
    } finally {
      setChangingPassword(false);
    }
  };

  const isGrace = Boolean(license?.grace_period_active);
  const isGraceExpired = license?.status === 'grace_expired';
  const isRevoked = license?.status === 'revoked' || license?.status === 'expired';
  const total = license?.sms_quota_total || 0;
  const used = license?.sms_quota_used || 0;
  const remaining = Math.max(0, total - used);

  return (
    <>
      <header className="navbar" style={{ flexWrap: 'wrap', gap: 12 }}>
        {/* Brand */}
        <div className="navbar-brand" style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <div style={{
            width: 38,
            height: 38,
            borderRadius: 11,
            background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 4px 12px rgba(5, 150, 105, 0.35)',
            flexShrink: 0
          }}>
            <MessageSquare size={19} fill="currentColor" strokeWidth={1.5} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{
              fontWeight: 800,
              fontSize: '0.98rem',
              color: '#0f172a',
              letterSpacing: '-0.025em',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              flexWrap: 'wrap'
            }}>
              <span>WhatsApp Business SMS</span>
              <span style={{
                fontSize: '0.64rem',
                fontWeight: 700,
                background: '#ecfdf5',
                color: '#059669',
                padding: '2px 6px',
                borderRadius: 6,
                border: '1px solid #a7f3d0'
              }}>
                PRO
              </span>
            </div>
            <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 500 }}>
              Meta Official Cloud API Suite
            </div>
          </div>
        </div>

        {/* Middle Status & Quota */}
        <div className="navbar-middle" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {/* License Pill */}
          {isGraceExpired ? (
            <div className="badge badge-red" title="Unreachable for 5+ days. Operations blocked.">
              <AlertOctagon size={13} />
              <span>5-DAY GRACE EXPIRED</span>
            </div>
          ) : isRevoked ? (
            <div className="badge badge-red">
              <AlertOctagon size={13} />
              <span>LICENSE {license?.status?.toUpperCase()}</span>
            </div>
          ) : isGrace ? (
            <div className="badge badge-amber" title="Super Admin offline. Running on 5-day grace period.">
              <AlertTriangle size={13} />
              <span>OFFLINE GRACE ({license?.grace_hours_remaining || 0}H)</span>
            </div>
          ) : (
            <div className="badge badge-green">
              <ShieldCheck size={13} />
              <span>LICENSE ACTIVE</span>
            </div>
          )}

          {/* SMS Quota Bar */}
          <div style={{
            background: 'var(--bg-surface-raised)',
            padding: '6px 12px',
            borderRadius: 10,
            border: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: '0.78rem',
            whiteSpace: 'nowrap'
          }}>
            <span style={{ color: 'var(--text-muted)' }}>SMS Quota:</span>
            <strong style={{ color: '#0f172a' }}>
              {used.toLocaleString()} / {total.toLocaleString()}
            </strong>
            <span style={{
              color: remaining > 0 ? '#059669' : '#dc2626',
              fontWeight: 700,
              fontSize: '0.74rem'
            }}>
              ({remaining.toLocaleString()} left)
            </span>
          </div>

          {/* Sync Ping Button */}
          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="btn btn-secondary"
            style={{ padding: '6px 10px', fontSize: '0.76rem', whiteSpace: 'nowrap' }}
            title="Sync with license server"
          >
            <RefreshCw size={13} className={syncing ? 'wa-spin' : ''} />
            <span>{syncing ? 'Syncing...' : 'Sync'}</span>
          </button>
        </div>

        {/* Right User & Actions */}
        <div className="navbar-actions" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div className="navbar-user-info" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a' }}>
              {user?.name || 'Authorized User'}
            </div>
            <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
              {user?.email}
            </div>
          </div>

          {/* System Settings Button */}
          <button
            type="button"
            onClick={() => setIsSettingsModalOpen(true)}
            className="btn btn-secondary"
            style={{ padding: '7px 10px', fontSize: '0.76rem', gap: 5, whiteSpace: 'nowrap' }}
            title="System Runtime Configuration"
          >
            <Settings size={14} />
            <span>Settings</span>
          </button>

          {/* Change Password Button */}
          <button
            type="button"
            onClick={() => {
              setIsPasswordModalOpen(true);
              setPasswordError(null);
              setPasswordSuccess(null);
            }}
            className="btn btn-secondary"
            style={{ padding: '7px 10px', fontSize: '0.76rem', gap: 5, whiteSpace: 'nowrap' }}
            title="Change Account Password"
          >
            <KeyRound size={14} />
            <span>Password</span>
          </button>

          {/* Sign Out Button */}
          <button
            type="button"
            onClick={onLogout}
            className="btn btn-secondary"
            style={{ padding: '7px 12px', fontSize: '0.76rem', gap: 5, whiteSpace: 'nowrap' }}
            title="Sign Out"
          >
            <LogOut size={14} />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      {/* Change Password Modal */}
      {isPasswordModalOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(15, 23, 42, 0.5)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 100,
          padding: 16
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: 20,
            maxWidth: 440,
            width: '100%',
            padding: '28px 26px',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
            border: '1px solid #e2e8f0',
            position: 'relative'
          }}>
            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: 'var(--accent-green-light)',
                  color: 'var(--accent-green)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <KeyRound size={20} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>Change Password</h3>
                  <p style={{ fontSize: '0.74rem', color: '#64748b' }}>Update your account login password</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsPasswordModalOpen(false)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 4 }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Alerts */}
            {passwordError && (
              <div style={{
                background: 'var(--accent-red-light)',
                border: '1px solid var(--accent-red-border)',
                borderRadius: 10,
                padding: '10px 12px',
                color: 'var(--accent-red)',
                fontSize: '0.8rem',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginBottom: 16
              }}>
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{passwordError}</span>
              </div>
            )}

            {passwordSuccess && (
              <div style={{
                background: 'var(--accent-green-light)',
                border: '1px solid var(--accent-green-border)',
                borderRadius: 10,
                padding: '10px 12px',
                color: 'var(--accent-green)',
                fontSize: '0.8rem',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginBottom: 16
              }}>
                <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                <span>{passwordSuccess}</span>
              </div>
            )}

            <form onSubmit={handleChangePassword}>
              <div className="form-group" style={{ marginBottom: 14 }}>
                <label className="form-label">Current Password</label>
                <input
                  type="password"
                  className="form-control"
                  placeholder="Enter your current password"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  required
                />
              </div>

              <div className="form-group" style={{ marginBottom: 14 }}>
                <label className="form-label">New Password</label>
                <input
                  type="password"
                  className="form-control"
                  placeholder="Minimum 6 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </div>

              <div className="form-group" style={{ marginBottom: 20 }}>
                <label className="form-label">Confirm New Password</label>
                <input
                  type="password"
                  className="form-control"
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsPasswordModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={changingPassword}
                >
                  {changingPassword ? (
                    <>
                      <Loader2 size={16} className="wa-spin" />
                      <span>Updating...</span>
                    </>
                  ) : (
                    <span>Save Password</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* System Settings Modal */}
      <SystemSettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
      />
    </>
  );
};
