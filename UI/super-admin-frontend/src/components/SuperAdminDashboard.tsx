import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Key, ShieldAlert, CheckCircle2, Shield, RefreshCw, Power, Copy, Check, Edit3, Trash2, Search, X, Sparkles, Zap, Lock, KeyRound, Mail, Loader2, AlertCircle, History, Calendar, Clock } from 'lucide-react';

const SUPER_ADMIN_URL = (import.meta.env.VITE_SUPER_ADMIN_URL || import.meta.env.VITE_API_URL || 'https://whatsapp-bulk-sms-project-rt6m.vercel.app').replace(/\/+$/, '');

export const SuperAdminDashboard: React.FC = () => {
  const [token, setToken] = useState<string>(localStorage.getItem('super_admin_token') || '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [licenses, setLicenses] = useState<any[]>([]);
  const [modes, setModes] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  // Modal license credentials viewer states
  const [selectedLicenseId, setSelectedLicenseId] = useState<string | null>(null);
  const [selectedLicenseKey, setSelectedLicenseKey] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  // Edit License Modal states
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editLicenseId, setEditLicenseId] = useState('');
  const [editAdminEmail, setEditAdminEmail] = useState('');
  const [editAdminName, setEditAdminName] = useState('');
  const [editMaxUsers, setEditMaxUsers] = useState(10);
  const [editSmsQuotaTotal, setEditSmsQuotaTotal] = useState(5000);
  const [editValidityDays, setEditValidityDays] = useState(365);
  const [editAllowedModes, setEditAllowedModes] = useState<string[]>(['mode1', 'mode2', 'mode3']);
  const [editStatus, setEditStatus] = useState('active');
  const [editUserPassword, setEditUserPassword] = useState('');

  // Quota History Modal state
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [historyLicense, setHistoryLicense] = useState<any>(null);
  const [quotaHistoryList, setQuotaHistoryList] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // ─── Forgot Password (Email OTP) State ─────────────────────────────
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState<1 | 2>(1);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState('');
  const [forgotSuccessMsg, setForgotSuccessMsg] = useState('');
  const [otpResendTimer, setOtpResendTimer] = useState(0);

  // ─── Change Password (Authenticated) State ─────────────────────────
  const [isChangePassModalOpen, setIsChangePassModalOpen] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newChangePassword, setNewChangePassword] = useState('');
  const [confirmChangePassword, setConfirmChangePassword] = useState('');
  const [changePassLoading, setChangePassLoading] = useState(false);
  const [changePassError, setChangePassError] = useState('');
  const [changePassSuccess, setChangePassSuccess] = useState('');

  // Form states to issue / renew license
  const [adminEmail, setAdminEmail] = useState('vendor@client.com');
  const [adminName, setAdminName] = useState('Acme Reseller Corp');
  const [maxUsers, setMaxUsers] = useState(10);
  const [smsQuotaTotal, setSmsQuotaTotal] = useState(5000);
  const [validityDays, setValidityDays] = useState(365);
  const [allowedModes, setAllowedModes] = useState<string[]>(['mode1', 'mode2', 'mode3']);

  useEffect(() => {
    if (token) {
      fetchData();
      const interval = setInterval(fetchData, 4000); // Live real-time sync every 4 seconds
      return () => clearInterval(interval);
    }
  }, [token]);

  const fetchData = async () => {
    try {
      setError('');
      const authHeader = { headers: { Authorization: `Bearer ${token}` } };
      const [licRes, modeRes] = await Promise.all([
        axios.get(`${SUPER_ADMIN_URL}/super-admin/admins`, authHeader),
        axios.get(`${SUPER_ADMIN_URL}/super-admin/modes`, authHeader)
      ]);
      setLicenses(licRes.data.licenses || []);
      setModes(modeRes.data.modes || []);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to fetch data');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setError('');
      const res = await axios.post(`${SUPER_ADMIN_URL}/super-admin/login`, { email, password });
      setToken(res.data.token);
      localStorage.setItem('super_admin_token', res.data.token);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Login failed');
    }
  };

  const handleIssueLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setError('');
      setMessage('');
      const res = await axios.post(
        `${SUPER_ADMIN_URL}/super-admin/admins`,
        {
          admin_email: adminEmail,
          admin_name: adminName,
          max_users: Number(maxUsers),
          sms_quota_total: Number(smsQuotaTotal),
          allowed_modes: allowedModes,
          validity_days: Number(validityDays)
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      
      setSelectedLicenseId(res.data.license.license_id);
      setSelectedLicenseKey(res.data.license.license_token);
      setIsModalOpen(true);
      setMessage(res.data.message || `License created successfully! Details shown below.`);
      fetchData();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to issue license');
    }
  };

  const openEditModal = (lic: any) => {
    setEditLicenseId(lic.license_id);
    setEditAdminEmail(lic.admin_email);
    setEditAdminName(lic.admin_name);
    setEditMaxUsers(lic.max_users || 10);
    setEditSmsQuotaTotal(lic.sms_quota_total || 5000);
    setEditValidityDays(365);
    const m = Array.isArray(lic.allowed_modes) ? lic.allowed_modes : (typeof lic.allowed_modes === 'string' ? JSON.parse(lic.allowed_modes) : ['mode1', 'mode2']);
    setEditAllowedModes(m);
    setEditStatus(lic.status || 'active');
    setEditUserPassword('');
    setIsEditModalOpen(true);
  };

  const handleUpdateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setError('');
      setMessage('');
      const res = await axios.patch(
        `${SUPER_ADMIN_URL}/super-admin/admins/${editLicenseId}`,
        {
          admin_email: editAdminEmail,
          admin_name: editAdminName,
          max_users: Number(editMaxUsers),
          sms_quota_total: Number(editSmsQuotaTotal),
          allowed_modes: editAllowedModes,
          validity_days: Number(editValidityDays),
          status: editStatus,
          password: editUserPassword.trim() || undefined
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      setIsEditModalOpen(false);
      setMessage(`License for ${editAdminEmail} updated successfully!`);
      fetchData();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to update license');
    }
  };

  const handleDeleteLicense = async (licenseId: string, adminEmail: string) => {
    if (!window.confirm(`Are you sure you want to completely delete the license for ${adminEmail}? This action cannot be undone.`)) {
      return;
    }
    try {
      setError('');
      setMessage('');
      await axios.delete(`${SUPER_ADMIN_URL}/super-admin/admins/${licenseId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setMessage(`License deleted successfully.`);
      fetchData();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to delete license');
    }
  };

  const toggleLicenseStatus = async (licenseId: string, currentStatus: string) => {
    try {
      const endpoint = currentStatus === 'active' ? 'revoke' : 'reactivate';
      await axios.patch(
        `${SUPER_ADMIN_URL}/super-admin/admins/${licenseId}/${endpoint}`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );
      fetchData();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Action failed');
    }
  };

  const openQuotaHistoryModal = async (lic: any) => {
    setHistoryLicense(lic);
    setIsHistoryModalOpen(true);
    setHistoryLoading(true);
    try {
      const res = await axios.get(`${SUPER_ADMIN_URL}/super-admin/admins/${lic.license_id}/history`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setQuotaHistoryList(res.data.history || []);
    } catch (e) {
      console.error(e);
      setQuotaHistoryList([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const toggleGlobalMode = async (modeKey: string, currentEnabled: boolean) => {
    try {
      await axios.patch(
        `${SUPER_ADMIN_URL}/super-admin/modes/${modeKey}`,
        { enabled_globally: !currentEnabled },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      fetchData();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to update mode kill-switch');
    }
  };

  const filteredLicenses = licenses.filter(lic => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      lic.admin_email?.toLowerCase().includes(q) ||
      lic.admin_name?.toLowerCase().includes(q) ||
      lic.license_id?.toLowerCase().includes(q)
    );
  });

  if (!token) {
    return (
      <div className="login-wrapper">
        <div className="login-split-card">

          {/* ─── LEFT: HERO BRANDING & VISUAL SHOWCASE ─── */}
          <div className="login-hero-panel">
            <img src="/login-banner.jpg" className="login-hero-bg" alt="Super Admin Center" />
            <div className="login-hero-overlay" />

            <div className="login-hero-content">
              <div className="login-hero-tag">
                <Sparkles size={13} /> Master Licensing Authority
              </div>

              <h1 className="login-hero-headline">
                Platform <span>Super Admin</span>
              </h1>

              <p className="login-hero-sub">
                Centralized cryptographic licensing, global mode kill-switches, and automated tenant phone-home synchronization.
              </p>

              <div className="login-feature-list">
                <div className="login-feature-item">
                  <div className="login-feature-icon"><Key size={15} /></div>
                  <div>
                    <strong style={{ display: 'block', fontSize: '0.82rem' }}>RS256 Signed Licensing</strong>
                    <span style={{ fontSize: '0.74rem', opacity: 0.8 }}>Cryptographic anti-tamper token generation</span>
                  </div>
                </div>

                <div className="login-feature-item">
                  <div className="login-feature-icon"><Power size={15} /></div>
                  <div>
                    <strong style={{ display: 'block', fontSize: '0.82rem' }}>Global Kill-Switch Engine</strong>
                    <span style={{ fontSize: '0.74rem', opacity: 0.8 }}>Platform-wide instantaneous engine disabling</span>
                  </div>
                </div>

                <div className="login-feature-item">
                  <div className="login-feature-icon"><Shield size={15} /></div>
                  <div>
                    <strong style={{ display: 'block', fontSize: '0.82rem' }}>Tenant Isolation & Quota</strong>
                    <span style={{ fontSize: '0.74rem', opacity: 0.8 }}>Reseller instance limits & master SMS pools</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="login-hero-footer">
              <span>&copy; 2026 WhatsApp Platform Authority</span>
              <span>🔒 Root Security Clearance</span>
            </div>
          </div>

          {/* ─── RIGHT: AUTHENTICATION FORM ─── */}
          <div className="login-form-panel">
            <div style={{ textAlign: 'center', marginBottom: '1.75rem' }}>
              <div style={{
                width: 52, height: 52, borderRadius: 16,
                background: 'linear-gradient(135deg, #2563eb 0%, #3b82f6 100%)',
                color: '#fff', display: 'flex', alignItems: 'center',
                justifyContent: 'center', margin: '0 auto 1rem',
                boxShadow: '0 8px 16px rgba(37, 99, 235, 0.25)'
              }}>
                <Shield size={26} />
              </div>
              <h2 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#0f172a', marginBottom: 4 }}>Super Admin Portal</h2>
              <p style={{ fontSize: '0.82rem', color: '#64748b' }}>Authenticate with root credentials to manage licenses</p>
            </div>

            {error && (
              <div style={{
                background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.2)',
                padding: '11px 14px', borderRadius: 10, color: '#dc2626', fontSize: '0.82rem',
                fontWeight: 600, marginBottom: '1.25rem'
              }}>
                {error}
              </div>
            )}

            <form onSubmit={handleLogin}>
              <div className="form-group">
                <label>Super Admin Email</label>
                <input
                  className="form-control"
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="admin@platform.com"
                  required
                />
              </div>

              <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                <label>Master Password</label>
                <input
                  className="form-control"
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                />
              </div>

              <button
                className="btn"
                style={{ width: '100%', justifyContent: 'center', background: 'var(--accent-blue)', padding: '12px' }}
                type="submit"
              >
                <Lock size={15} /> Authenticate Super Admin
              </button>

              <div style={{ textAlign: 'center', marginTop: 16 }}>
                <button
                  type="button"
                  onClick={() => { setIsForgotModalOpen(true); setForgotStep(1); setForgotError(''); setForgotSuccessMsg(''); setForgotOtp(''); setForgotNewPassword(''); setForgotConfirmPassword(''); }}
                  style={{ background: 'none', border: 'none', color: 'var(--accent-blue)', fontSize: '0.82rem', cursor: 'pointer', fontWeight: 600, textDecoration: 'underline' }}
                >
                  <KeyRound size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  Forgot Password?
                </button>
              </div>
            </form>
          </div>

        </div>

        {/* ─── FORGOT PASSWORD (EMAIL OTP) MODAL ─── */}
        {isForgotModalOpen && (
          <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 20 }}>
            <div className="card" style={{ maxWidth: 480, width: '100%', margin: 0 }}>
              <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <KeyRound style={{ color: 'var(--accent-blue)' }} size={20} />
                  <span>Reset Super Admin Password</span>
                </div>
                <button onClick={() => setIsForgotModalOpen(false)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                  <X size={18} />
                </button>
              </div>

              {forgotError && (
                <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid var(--accent-red)', padding: '10px 14px', borderRadius: 8, color: 'var(--accent-red)', fontSize: '0.82rem', marginTop: 14 }}>
                  {forgotError}
                </div>
              )}
              {forgotSuccessMsg && (
                <div style={{ background: 'rgba(37,99,235,0.1)', border: '1px solid var(--accent-blue)', padding: '10px 14px', borderRadius: 8, color: 'var(--accent-blue)', fontSize: '0.82rem', marginTop: 14 }}>
                  {forgotSuccessMsg}
                </div>
              )}

              {/* Step 1: Enter Email */}
              {forgotStep === 1 && (
                <form onSubmit={async (e) => {
                  e.preventDefault();
                  if (!forgotEmail.trim()) { setForgotError('Please enter your email'); return; }
                  setForgotLoading(true); setForgotError(''); setForgotSuccessMsg('');
                  try {
                    const res = await axios.post(`${SUPER_ADMIN_URL}/super-admin/forgot-password/send-otp`, { email: forgotEmail.trim() });
                    setForgotSuccessMsg(res.data.message || 'If this email is registered, a verification code has been sent.');
                    setForgotStep(2);
                    setOtpResendTimer(60);
                    const interval = setInterval(() => { setOtpResendTimer(prev => { if (prev <= 1) { clearInterval(interval); return 0; } return prev - 1; }); }, 1000);
                  } catch (err: any) { setForgotError(err.response?.data?.error || 'Failed to send OTP.'); }
                  setForgotLoading(false);
                }} style={{ marginTop: 16 }}>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: 14 }}>
                    Enter your Super Admin email. A 6-digit OTP will be sent for verification.
                  </p>
                  <div className="form-group">
                    <label>Super Admin Email</label>
                    <input className="form-control" type="email" placeholder="admin@platform.com" value={forgotEmail} onChange={e => setForgotEmail(e.target.value)} required />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
                    <button type="button" className="btn btn-secondary" onClick={() => setIsForgotModalOpen(false)}>Cancel</button>
                    <button type="submit" className="btn" style={{ background: 'var(--accent-blue)' }} disabled={forgotLoading}>
                      {forgotLoading ? <><Loader2 size={15} className="wa-spin" /> Sending...</> : 'Send 6-Digit OTP'}
                    </button>
                  </div>
                </form>
              )}

              {/* Step 2: Enter OTP + New Password */}
              {forgotStep === 2 && (
                <form onSubmit={async (e) => {
                  e.preventDefault();
                  if (!forgotOtp.trim() || forgotOtp.trim().length !== 6) { setForgotError('Please enter the 6-digit OTP code'); return; }
                  if (!forgotNewPassword || forgotNewPassword.length < 6) { setForgotError('New password must be at least 6 characters'); return; }
                  if (!/[A-Z]/.test(forgotNewPassword) || !/[0-9]/.test(forgotNewPassword)) { setForgotError('Password must contain at least one uppercase letter and one number'); return; }
                  if (forgotNewPassword !== forgotConfirmPassword) { setForgotError('New passwords do not match'); return; }
                  setForgotLoading(true); setForgotError(''); setForgotSuccessMsg('');
                  try {
                    const res = await axios.post(`${SUPER_ADMIN_URL}/super-admin/forgot-password/verify-otp`, {
                      email: forgotEmail.trim(), otp: forgotOtp.trim(), new_password: forgotNewPassword
                    });
                    setForgotSuccessMsg(res.data.message || 'Password reset successfully!');
                    setTimeout(() => { setIsForgotModalOpen(false); setForgotStep(1); }, 2000);
                  } catch (err: any) { setForgotError(err.response?.data?.error || 'Invalid OTP or reset failed.'); }
                  setForgotLoading(false);
                }} style={{ marginTop: 16 }}>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: 14 }}>
                    Enter the 6-digit OTP sent to <strong>{forgotEmail}</strong> and choose your new password.
                  </p>
                  <div className="form-group">
                    <label>6-Digit OTP Code</label>
                    <input className="form-control" type="text" maxLength={6} placeholder="123456" value={forgotOtp} onChange={e => setForgotOtp(e.target.value.replace(/\D/g, ''))} style={{ fontSize: '1.2rem', fontFamily: 'monospace', letterSpacing: 6, textAlign: 'center', fontWeight: 800 }} required />
                  </div>
                  <div className="form-group">
                    <label>New Password</label>
                    <input className="form-control" type="password" placeholder="Min. 6 chars, 1 uppercase, 1 number" value={forgotNewPassword} onChange={e => setForgotNewPassword(e.target.value)} required />
                  </div>
                  <div className="form-group">
                    <label>Confirm New Password</label>
                    <input className="form-control" type="password" placeholder="Re-enter new password" value={forgotConfirmPassword} onChange={e => setForgotConfirmPassword(e.target.value)} required />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 20 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <button type="button" onClick={() => { setForgotStep(1); setForgotError(''); setForgotSuccessMsg(''); }} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '0.82rem', cursor: 'pointer' }}>← Re-enter Email</button>
                      <span style={{ color: '#cbd5e1' }}>|</span>
                      <button type="button" disabled={otpResendTimer > 0} style={{ background: 'none', border: 'none', color: otpResendTimer > 0 ? 'var(--text-muted)' : 'var(--accent-blue)', fontSize: '0.82rem', cursor: otpResendTimer > 0 ? 'not-allowed' : 'pointer', fontWeight: 600 }}>
                        {otpResendTimer > 0 ? `Resend in ${otpResendTimer}s` : 'Resend OTP'}
                      </button>
                    </div>
                    <div style={{ display: 'flex', gap: 10 }}>
                      <button type="button" className="btn btn-secondary" onClick={() => setIsForgotModalOpen(false)}>Cancel</button>
                      <button type="submit" className="btn" style={{ background: 'var(--accent-blue)' }} disabled={forgotLoading}>
                        {forgotLoading ? <><Loader2 size={15} className="wa-spin" /> Resetting...</> : 'Verify & Reset Password'}
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <h2 style={{ fontSize: '1.4rem' }}><Shield style={{ color: 'var(--accent-green)', verticalAlign: 'middle', marginRight: 8 }} /> Platform Super Admin Console</h2>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn" style={{ background: 'var(--accent-blue)', fontSize: '0.82rem', padding: '8px 16px' }} onClick={() => { setIsChangePassModalOpen(true); setChangePassError(''); setChangePassSuccess(''); setOldPassword(''); setNewChangePassword(''); setConfirmChangePassword(''); }}>
            <KeyRound size={14} /> Change Password
          </button>
          <button className="btn btn-secondary" onClick={() => { setToken(''); localStorage.removeItem('super_admin_token'); }}>
            Sign Out
          </button>
        </div>
      </div>

      {/* ─── CHANGE PASSWORD MODAL ─── */}
      {isChangePassModalOpen && (
        <div className="wa-modal-overlay">
          <div className="wa-modal-card" style={{ maxWidth: 440 }}>
            <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Lock style={{ color: 'var(--accent-blue)' }} size={20} />
                <span>Change Super Admin Password</span>
              </div>
              <button onClick={() => setIsChangePassModalOpen(false)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            {changePassError && <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid var(--accent-red)', padding: '10px 14px', borderRadius: 8, color: 'var(--accent-red)', fontSize: '0.82rem', marginTop: 14 }}>{changePassError}</div>}
            {changePassSuccess && <div style={{ background: 'rgba(37,99,235,0.1)', border: '1px solid var(--accent-blue)', padding: '10px 14px', borderRadius: 8, color: 'var(--accent-blue)', fontSize: '0.82rem', marginTop: 14 }}>{changePassSuccess}</div>}
            <form onSubmit={async (e) => {
              e.preventDefault();
              if (!oldPassword || !newChangePassword) { setChangePassError('All fields are required'); return; }
              if (newChangePassword.length < 6) { setChangePassError('New password must be at least 6 characters'); return; }
              if (!/[A-Z]/.test(newChangePassword) || !/[0-9]/.test(newChangePassword)) { setChangePassError('Password must contain at least one uppercase letter and one number'); return; }
              if (newChangePassword !== confirmChangePassword) { setChangePassError('New passwords do not match'); return; }
              setChangePassLoading(true); setChangePassError(''); setChangePassSuccess('');
              try {
                const res = await axios.post(`${SUPER_ADMIN_URL}/super-admin/change-password`, { old_password: oldPassword, new_password: newChangePassword }, { headers: { Authorization: `Bearer ${token}` } });
                setChangePassSuccess(res.data.message || 'Password changed successfully!');
                setTimeout(() => setIsChangePassModalOpen(false), 2000);
              } catch (err: any) { setChangePassError(err.response?.data?.error || 'Failed to change password.'); }
              setChangePassLoading(false);
            }} style={{ marginTop: 16 }}>
              <div className="form-group"><label>Current Password</label><input className="form-control" type="password" value={oldPassword} onChange={e => setOldPassword(e.target.value)} required /></div>
              <div className="form-group"><label>New Password</label><input className="form-control" type="password" placeholder="Min. 6 chars, 1 uppercase, 1 number" value={newChangePassword} onChange={e => setNewChangePassword(e.target.value)} required /></div>
              <div className="form-group"><label>Confirm New Password</label><input className="form-control" type="password" value={confirmChangePassword} onChange={e => setConfirmChangePassword(e.target.value)} required /></div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setIsChangePassModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn" style={{ background: 'var(--accent-blue)' }} disabled={changePassLoading}>
                  {changePassLoading ? <><Loader2 size={15} className="wa-spin" /> Saving...</> : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {error && <div style={{ background: 'rgba(239,68,68,0.2)', border: '1px solid var(--accent-red)', padding: 12, borderRadius: 8, marginBottom: 16 }}>{error}</div>}
      {message && <div style={{ background: 'rgba(37,211,102,0.2)', border: '1px solid var(--accent-green)', padding: 12, borderRadius: 8, marginBottom: 16 }}>{message}</div>}

      <div className="grid-2">
        {/* Issue / Renew License Form */}
        <div className="card">
          <div className="card-title"><Key style={{ color: 'var(--accent-green)' }} /> Issue / Renew Vendor License</div>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>
            Entering an existing reseller email will automatically update & renew their license without creating duplicate records.
          </p>
          <form onSubmit={handleIssueLicense}>
            <div className="form-group">
              <label>Reseller Admin Email</label>
              <input className="form-control" value={adminEmail} onChange={e => setAdminEmail(e.target.value)} required />
            </div>
            <div className="form-group">
              <label>Reseller / Vendor Name</label>
              <input className="form-control" value={adminName} onChange={e => setAdminName(e.target.value)} required />
            </div>
            <div className="grid-3">
              <div className="form-group">
                <label>Max User Accounts</label>
                <input className="form-control" type="number" value={maxUsers} onChange={e => setMaxUsers(Number(e.target.value))} required />
              </div>
              <div className="form-group">
                <label>Total SMS Quota</label>
                <input className="form-control" type="number" value={smsQuotaTotal} onChange={e => setSmsQuotaTotal(Number(e.target.value))} required />
              </div>
              <div className="form-group">
                <label>Validity (Days)</label>
                <input className="form-control" type="number" value={validityDays} onChange={e => setValidityDays(Number(e.target.value))} required min={1} />
              </div>
            </div>
            <div className="form-group">
              <label>Permitted Sending Modes</label>
              <div style={{ display: 'flex', gap: 15, marginTop: 6, flexWrap: 'wrap' }}>
                {[
                  { id: 'mode1', label: 'MODE 1' },
                  { id: 'mode2', label: 'MODE 2' },
                  { id: 'mode3', label: 'MODE 3 (Official Business API)' }
                ].map(m => (
                  <label key={m.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: '0.82rem', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={allowedModes.includes(m.id)}
                      onChange={e => {
                        if (e.target.checked) setAllowedModes([...allowedModes, m.id]);
                        else setAllowedModes(allowedModes.filter(x => x !== m.id));
                      }}
                    />
                    {m.label}
                  </label>
                ))}
              </div>
            </div>
            <button className="btn" type="submit">Generate Signed RS256 License</button>
          </form>
        </div>

        {/* Global Mode Kill-Switches */}
        <div className="card">
          <div className="card-title"><Power style={{ color: 'var(--accent-amber)' }} /> Global Mode Kill-Switches</div>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: 16 }}>
            Globally enable or disable sending engines platform-wide. Vendor backends sync this setting on phone-home checks.
          </p>
          {modes.map(mode => (
            <div key={mode.mode_key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0', borderBottom: '1px solid var(--border-color)' }}>
              <div>
                <strong>{mode.display_name}</strong> ({mode.mode_key})
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Priority #{mode.priority}</div>
              </div>
              <button
                className={`btn ${mode.enabled_globally ? 'btn-secondary' : 'btn-danger'}`}
                onClick={() => toggleGlobalMode(mode.mode_key, mode.enabled_globally)}
              >
                {mode.enabled_globally ? 'Globally Enabled' : 'KILL-SWITCHED (DISABLED)'}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Licenses Table */}
      <div className="card">
        <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <span>Registered Reseller Licenses ({filteredLicenses.length})</span>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Search size={14} style={{ position: 'absolute', left: 10, color: 'var(--text-muted)' }} />
                  <input
                className="form-control"
                placeholder="Search by email or name..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                style={{ paddingLeft: 30, fontSize: '0.85rem', width: 220 }}
              />
            </div>
            <button className="btn btn-secondary" onClick={fetchData}><RefreshCw size={14} /> Refresh</button>
          </div>
        </div>
        <div className="table-responsive">
          <table>
            <thead>
              <tr>
                <th>License ID</th>
                <th>Admin / Organization</th>
                <th>Max Users</th>
                <th>SMS Quota</th>
                <th>Allowed Modes</th>
                <th>Expiration / Validity</th>
                <th>Reported Usage</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredLicenses.map(lic => (
                <tr key={lic.license_id}>
                  <td>
                    <span style={{ fontFamily: 'monospace', fontSize: '0.75rem', background: '#f1f5f9', padding: '3px 6px', borderRadius: 4 }}>
                      {lic.license_id.slice(0, 8)}...
                    </span>
                  </td>
                  <td>
                    <strong>{lic.admin_name}</strong>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{lic.admin_email}</div>
                  </td>
                  <td>{lic.max_users}</td>
                  <td><strong>{lic.sms_quota_total.toLocaleString()}</strong></td>
                  <td>{Array.isArray(lic.allowed_modes) ? lic.allowed_modes.join(', ') : lic.allowed_modes}</td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{new Date(lic.expires_at).toLocaleDateString()}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{new Date(lic.expires_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                  </td>
                  <td>
                    <div>SMS Used: <strong>{lic.last_reported_sms_used || 0}</strong></div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Active Users: {lic.last_reported_active_users || 0}</div>
                  </td>
                  <td>
                    <span className={`badge badge-${lic.status}`}>{lic.status}</span>
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button
                      className="btn btn-secondary"
                      style={{ marginRight: 6 }}
                      title="View Full SMS & Quota History"
                      onClick={() => openQuotaHistoryModal(lic)}
                    >
                      <History size={14} style={{ verticalAlign: 'middle', marginRight: 3 }} /> History
                    </button>
                    <button
                      className="btn btn-secondary"
                      style={{ marginRight: 6 }}
                      title="Edit License Quota & Details"
                      onClick={() => openEditModal(lic)}
                    >
                      <Edit3 size={14} style={{ verticalAlign: 'middle' }} /> Edit
                    </button>
                    <button
                      className={`btn ${lic.status === 'active' ? 'btn-danger' : 'btn'}`}
                      style={{ marginRight: 6 }}
                      onClick={() => toggleLicenseStatus(lic.license_id, lic.status)}
                    >
                      {lic.status === 'active' ? 'Revoke' : 'Reactivate'}
                    </button>
                    <button
                      className="btn btn-secondary"
                      style={{ marginRight: 6 }}
                      onClick={() => {
                        setSelectedLicenseId(lic.license_id);
                        setSelectedLicenseKey(lic.license_token);
                        setIsModalOpen(true);
                      }}
                    >
                      View Key
                    </button>
                    <button
                      className="btn btn-danger"
                      style={{ padding: '6px 10px' }}
                      title="Delete License Record"
                      onClick={() => handleDeleteLicense(lic.license_id, lic.admin_email)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit License Modal */}
      {isEditModalOpen && (
        <div className="wa-modal-overlay">
          <div className="wa-modal-card" style={{ maxWidth: 550 }}>
            <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Edit3 style={{ color: 'var(--accent-green)' }} /> Edit License & Quota
              </div>
              <button className="btn btn-secondary" style={{ padding: 4 }} onClick={() => setIsEditModalOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleUpdateLicense} style={{ marginTop: 14 }}>
              <div className="form-group">
                <label>Reseller Admin Email</label>
                <input className="form-control" value={editAdminEmail} onChange={e => setEditAdminEmail(e.target.value)} required />
              </div>
              <div className="form-group">
                <label>Reseller / Vendor Name</label>
                <input className="form-control" value={editAdminName} onChange={e => setEditAdminName(e.target.value)} required />
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label>Max User Accounts</label>
                  <input className="form-control" type="number" value={editMaxUsers} onChange={e => setEditMaxUsers(Number(e.target.value))} required />
                </div>
                <div className="form-group">
                  <label>Total SMS Quota</label>
                  <input className="form-control" type="number" value={editSmsQuotaTotal} onChange={e => setEditSmsQuotaTotal(Number(e.target.value))} required />
                </div>
              </div>
              <div className="grid-2">
                <div className="form-group">
                  <label>Extend Validity (Days from today)</label>
                  <input className="form-control" type="number" value={editValidityDays} onChange={e => setEditValidityDays(Number(e.target.value))} required min={1} />
                </div>
                <div className="form-group">
                  <label>License Status</label>
                  <select className="form-control" value={editStatus} onChange={e => setEditStatus(e.target.value)}>
                    <option value="active">Active</option>
                    <option value="revoked">Revoked</option>
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label>Permitted Sending Modes</label>
                <div style={{ display: 'flex', gap: 15, marginTop: 6, flexWrap: 'wrap' }}>
                  {[
                    { id: 'mode1', label: 'MODE 1' },
                    { id: 'mode2', label: 'MODE 2' },
                    { id: 'mode3', label: 'MODE 3 (Official Business API)' }
                  ].map(m => (
                    <label key={m.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: '0.82rem', fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        checked={editAllowedModes.includes(m.id)}
                        onChange={e => {
                          if (e.target.checked) setEditAllowedModes([...editAllowedModes, m.id]);
                          else setEditAllowedModes(editAllowedModes.filter(x => x !== m.id));
                        }}
                      />
                      {m.label}
                    </label>
                  ))}
                </div>
              </div>
              <div className="form-group" style={{ marginTop: 14 }}>
                <label>Direct Reset Client Password (Optional)</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="Enter new password to reset without OTP or old password (or leave blank)"
                  value={editUserPassword}
                  onChange={e => setEditUserPassword(e.target.value)}
                />
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block', marginTop: 4 }}>
                  ⚡ Directly updates client login password instantly without requiring OTP or current password.
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, borderTop: '1px solid var(--border-color)', paddingTop: 14, marginTop: 16 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setIsEditModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn">
                  Save Changes & Re-sign Token
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* License Credentials Modal */}
      {isModalOpen && (
        <div className="wa-modal-overlay">
          <div className="wa-modal-card" style={{ maxWidth: 600 }}>
            <div className="card-title" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: 10 }}>
              <Key style={{ color: 'var(--accent-green)' }} /> Issued Reseller License Credentials
            </div>
            
            <div style={{ margin: '16px 0' }}>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: 12 }}>
                Copy and share these license credentials with the reseller admin. They are required to activate their backend instance.
              </p>

              {/* License ID */}
              <div className="form-group" style={{ marginBottom: 16 }}>
                <label>License ID (UUID)</label>
                <div style={{ display: 'flex', gap: 10 }}>
                  <input className="form-control" readOnly value={selectedLicenseId || ''} />
                  <button className="btn btn-secondary" onClick={() => {
                    navigator.clipboard.writeText(selectedLicenseId || '');
                    setCopiedId(true);
                    setTimeout(() => setCopiedId(false), 2000);
                  }}>
                    {copiedId ? <Check size={16} /> : <Copy size={16} />}
                  </button>
                </div>
              </div>

              {/* License Key (JWT) */}
              <div className="form-group">
                <label>Signed License Token (RS256 JWT)</label>
                <div style={{ position: 'relative' }}>
                  <textarea
                    className="form-control"
                    rows={6}
                    readOnly
                    value={selectedLicenseKey || ''}
                    style={{ fontFamily: 'monospace', fontSize: '0.75rem', paddingRight: 50, wordBreak: 'break-all' }}
                  />
                  <button className="btn btn-secondary" style={{
                    position: 'absolute', top: 10, right: 10, padding: 8
                  }} onClick={() => {
                    navigator.clipboard.writeText(selectedLicenseKey || '');
                    setCopiedKey(true);
                    setTimeout(() => setCopiedKey(false), 2000);
                  }}>
                    {copiedKey ? <Check size={16} /> : <Copy size={16} />}
                  </button>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid var(--border-color)', paddingTop: 14 }}>
              <button className="btn" onClick={() => setIsModalOpen(false)}>
                Done / Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── SMS QUOTA ALLOCATION AUDIT HISTORY MODAL ─── */}
      {isHistoryModalOpen && (
        <div className="wa-modal-overlay">
          <div className="wa-modal-card" style={{ maxWidth: 850 }}>
            <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <History style={{ color: 'var(--accent-blue)' }} size={22} />
                <div>
                  <span style={{ fontWeight: 800 }}>SMS Quota & Validity Assignment History</span>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 'normal' }}>
                    {historyLicense?.admin_name} ({historyLicense?.admin_email})
                  </div>
                </div>
              </div>
              <button onClick={() => setIsHistoryModalOpen(false)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <div style={{ marginTop: 16 }}>
              {historyLoading ? (
                <div style={{ textAlign: 'center', padding: '3rem 0', color: 'var(--text-muted)' }}>
                  <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px' }} />
                  <div>Loading quota allocation timeline...</div>
                </div>
              ) : quotaHistoryList.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '3rem 0', color: 'var(--text-muted)' }}>
                  <History size={32} style={{ margin: '0 auto 8px', opacity: 0.5 }} />
                  <div>No previous allocation history found for this license.</div>
                </div>
              ) : (
                <div className="table-responsive">
                  <table className="wa-table" style={{ width: '100%', fontSize: '0.84rem' }}>
                    <thead>
                      <tr>
                        <th>Date & Time</th>
                        <th>Action</th>
                        <th>SMS Added / Assigned</th>
                        <th>Total Quota Balance</th>
                        <th>Validity (Days)</th>
                        <th>Expires At</th>
                        <th>Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {quotaHistoryList.map((item: any) => (
                        <tr key={item.id}>
                          <td style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                            <Clock size={12} style={{ display: 'inline', marginRight: 4 }} />
                            {new Date(item.created_at).toLocaleString()}
                          </td>
                          <td>
                            <span style={{
                              padding: '3px 8px',
                              borderRadius: 8,
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              textTransform: 'uppercase',
                              background: item.action_type === 'issued' ? 'rgba(5,150,105,0.1)' : item.action_type === 'quota_added' ? 'rgba(37,99,235,0.1)' : 'rgba(217,119,6,0.1)',
                              color: item.action_type === 'issued' ? 'var(--accent-green)' : item.action_type === 'quota_added' ? 'var(--accent-blue)' : 'var(--accent-amber)'
                            }}>
                              {item.action_type?.replace('_', ' ')}
                            </span>
                          </td>
                          <td style={{ fontWeight: 800, color: item.sms_assigned > 0 ? 'var(--accent-green)' : 'inherit' }}>
                            {item.sms_assigned > 0 ? `+${item.sms_assigned.toLocaleString()}` : item.sms_assigned} SMS
                          </td>
                          <td style={{ fontWeight: 700 }}>
                            {item.total_quota_after?.toLocaleString()} SMS
                          </td>
                          <td>
                            <span style={{ fontWeight: 700, color: 'var(--accent-blue)' }}>
                              {item.validity_days} Days
                            </span>
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <Calendar size={12} style={{ display: 'inline', marginRight: 4, color: 'var(--text-muted)' }} />
                            {new Date(item.expires_at).toLocaleDateString()}
                          </td>
                          <td style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                            {item.notes || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid var(--border-color)', paddingTop: 14, marginTop: 16 }}>
              <button className="btn" onClick={() => setIsHistoryModalOpen(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
