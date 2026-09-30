import React, { useState } from 'react';
import axios from 'axios';
import {
  Users, User, Shield, MessageSquare, LogOut, Loader2, KeyRound,
  Sparkles, AlertCircle, CheckCircle2, Lock, Mail, ArrowRight, X, Key, Check, Zap
} from 'lucide-react';
import { VendorAdminDashboard } from './components/VendorAdminDashboard';
import { UserDashboard } from './components/UserDashboard';

const VENDOR_URL = (import.meta.env.VITE_VENDOR_URL || import.meta.env.VITE_API_URL || 'http://localhost:5001').replace(/\/+$/, '');

type LoginRole = 'admin' | 'user';
type AdminLoginMode = 'standard' | 'activate';

export const App: React.FC = () => {
  const [authState, setAuthState] = useState<{ token: string | null; role: 'admin' | 'user' | null; userEmail?: string; userName?: string }>(() => {
    const adminToken = localStorage.getItem('vendor_admin_token');
    const userToken = localStorage.getItem('vendor_user_token');
    const email = localStorage.getItem('vendor_user_email') || '';
    const name = localStorage.getItem('vendor_user_name') || '';

    if (adminToken) return { token: adminToken, role: 'admin', userEmail: email, userName: name };
    if (userToken) return { token: userToken, role: 'user', userEmail: email, userName: name };
    return { token: null, role: null };
  });

  // Login UI selection
  const [activeRole, setActiveRole] = useState<LoginRole>('admin');
  const [adminMode, setAdminMode] = useState<AdminLoginMode>('standard');

  // Standard Login fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // First-time activation fields
  const [licenseId, setLicenseId] = useState('');
  const [licenseKey, setLicenseKey] = useState('');
  const [activationAdminPassword, setActivationAdminPassword] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // ─── Forgot Password (Email OTP) State ─────────────────────────────
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState<1 | 2>(1);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [forgotUserType, setForgotUserType] = useState<'admin' | 'user'>('user');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState('');
  const [forgotSuccessMsg, setForgotSuccessMsg] = useState('');
  const [otpResendTimer, setOtpResendTimer] = useState(0);

  // ─── Change Password (Authenticated) State ─────────────────────────
  const [isChangePassModalOpen, setIsChangePassModalOpen] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changePassLoading, setChangePassLoading] = useState(false);
  const [changePassError, setChangePassError] = useState('');
  const [changePassSuccess, setChangePassSuccess] = useState('');

  // Admin standard login
  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) return;

    setIsLoading(true);
    setError('');
    setSuccessMsg('');

    try {
      const res = await axios.post(`${VENDOR_URL}/admin/login`, { email, password });
      const token = res.data.token;
      const adminName = res.data.admin?.name || 'Admin';
      const adminEmail = res.data.admin?.email || email;

      localStorage.setItem('vendor_admin_token', token);
      localStorage.setItem('vendor_user_email', adminEmail);
      localStorage.setItem('vendor_user_name', adminName);

      setAuthState({ token, role: 'admin', userEmail: adminEmail, userName: adminName });
      setIsLoading(false);
    } catch (err: any) {
      setIsLoading(false);
      const errMsg = err.response?.data?.error || 'Invalid admin credentials';
      setError(errMsg);
    }
  };

  // Admin first-time activation
  const handleAdminActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!licenseId.trim() || !licenseKey.trim()) {
      setError('Please provide both License ID and License Token Key');
      return;
    }

    setIsLoading(true);
    setError('');
    setSuccessMsg('');

    try {
      const res = await axios.post(`${VENDOR_URL}/admin/activate`, {
        license_id: licenseId.trim(),
        license_key: licenseKey.trim(),
        admin_password: activationAdminPassword || 'Admin@123456'
      });

      const token = res.data.token;
      const adminEmail = res.data.activation?.admin_email || 'admin@vendor.com';
      const adminName = res.data.activation?.admin_name || 'Reseller Admin';

      setSuccessMsg(`System activated successfully for ${adminEmail}! Logging in...`);

      if (token) {
        localStorage.setItem('vendor_admin_token', token);
        localStorage.setItem('vendor_user_email', adminEmail);
        localStorage.setItem('vendor_user_name', adminName);

        setTimeout(() => {
          setAuthState({ token, role: 'admin', userEmail: adminEmail, userName: adminName });
          setIsLoading(false);
        }, 1200);
      } else {
        setEmail(adminEmail);
        setPassword(activationAdminPassword || 'Admin@123456');
        setAdminMode('standard');
        setIsLoading(false);
      }
    } catch (err: any) {
      setIsLoading(false);
      setError(err.response?.data?.error || 'License activation failed. Verify your License ID & Token.');
    }
  };

  // End-user / client login
  const handleUserLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) return;

    setIsLoading(true);
    setError('');
    setSuccessMsg('');

    try {
      const res = await axios.post(`${VENDOR_URL}/user/login`, { email, password });
      const token = res.data.token;
      const userName = res.data.user?.name || 'User';
      const userEmail = res.data.user?.email || email;

      localStorage.setItem('vendor_user_token', token);
      localStorage.setItem('vendor_user_email', userEmail);
      localStorage.setItem('vendor_user_name', userName);
      if (res.data.user?.id) {
        localStorage.setItem('vendor_user_id', String(res.data.user.id));
      }

      setAuthState({ token, role: 'user', userEmail, userName });
      setIsLoading(false);
    } catch (err: any) {
      setIsLoading(false);
      setError(err.response?.data?.error || 'Invalid client email or password. Please check with your Admin.');
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('vendor_admin_token');
    localStorage.removeItem('vendor_user_token');
    localStorage.removeItem('vendor_user_email');
    localStorage.removeItem('vendor_user_name');
    localStorage.removeItem('vendor_user_id');
    setAuthState({ token: null, role: null });
    setEmail('');
    setPassword('');
  };

  // ─── Handle Send Forgot Password OTP (Step 1) ──────────────────────
  const handleSendForgotOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotEmail.trim()) {
      setForgotError('Please enter your registered email');
      return;
    }

    // Basic client-side email format check
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(forgotEmail.trim())) {
      setForgotError('Please enter a valid email address');
      return;
    }

    setForgotLoading(true);
    setForgotError('');
    setForgotSuccessMsg('');

    try {
      const res = await axios.post(`${VENDOR_URL}/auth/forgot-password/send-otp`, {
        email: forgotEmail.trim(),
        user_type: forgotUserType
      });

      setForgotSuccessMsg(res.data.message || 'If this email is registered, a verification code has been sent.');
      setForgotStep(2);
      setForgotLoading(false);

      // Start 60-second resend cooldown
      setOtpResendTimer(60);
      const interval = setInterval(() => {
        setOtpResendTimer(prev => {
          if (prev <= 1) { clearInterval(interval); return 0; }
          return prev - 1;
        });
      }, 1000);
    } catch (err: any) {
      setForgotLoading(false);
      setForgotError(err.response?.data?.error || 'Failed to send OTP. Please try again later.');
    }
  };

  // ─── Handle Verify Forgot Password OTP (Step 2) ────────────────────
  const handleVerifyForgotOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotOtp.trim() || forgotOtp.trim().length !== 6) {
      setForgotError('Please enter the 6-digit OTP code');
      return;
    }
    if (!forgotNewPassword || forgotNewPassword.length < 6) {
      setForgotError('New password must be at least 6 characters');
      return;
    }
    if (!/[A-Z]/.test(forgotNewPassword) || !/[0-9]/.test(forgotNewPassword)) {
      setForgotError('Password must contain at least one uppercase letter and one number');
      return;
    }
    if (forgotNewPassword !== forgotConfirmPassword) {
      setForgotError('New passwords do not match');
      return;
    }

    setForgotLoading(true);
    setForgotError('');
    setForgotSuccessMsg('');

    try {
      const res = await axios.post(`${VENDOR_URL}/auth/forgot-password/verify-otp`, {
        email: forgotEmail.trim(),
        otp: forgotOtp.trim(),
        new_password: forgotNewPassword,
        user_type: forgotUserType
      });

      setForgotSuccessMsg(res.data.message || 'Password reset successfully!');
      setForgotLoading(false);

      // Pre-fill login email and switch to standard login
      setEmail(forgotEmail.trim());
      setTimeout(() => {
        setIsForgotModalOpen(false);
        setForgotStep(1);
        setForgotOtp('');
        setForgotNewPassword('');
        setForgotConfirmPassword('');
        setSuccessMsg('Password reset successfully! Please log in with your new password.');
      }, 1500);
    } catch (err: any) {
      setForgotLoading(false);
      setForgotError(err.response?.data?.error || 'Invalid OTP or failed to reset password.');
    }
  };

  // ─── Handle Authenticated Change Password ──────────────────────────
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldPassword.trim() || !newPassword.trim()) {
      setChangePassError('Please fill in all fields');
      return;
    }
    if (newPassword.length < 6) {
      setChangePassError('New password must be at least 6 characters');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setChangePassError('New passwords do not match');
      return;
    }

    setChangePassLoading(true);
    setChangePassError('');
    setChangePassSuccess('');

    try {
      const res = await axios.post(
        `${VENDOR_URL}/auth/change-password`,
        { old_password: oldPassword, new_password: newPassword },
        { headers: { Authorization: `Bearer ${authState.token}` } }
      );

      setChangePassSuccess(res.data.message || 'Password updated successfully!');
      setChangePassLoading(false);
      setTimeout(() => {
        setIsChangePassModalOpen(false);
        setOldPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        setChangePassSuccess('');
      }, 1500);
    } catch (err: any) {
      setChangePassLoading(false);
      setChangePassError(err.response?.data?.error || 'Failed to update password. Verify current password.');
    }
  };

  // ─── Unauthenticated: Login View ────────────────────────────────────
  if (!authState.token) {
    return (
      <div className="login-wrapper">
        <div className="login-split-card">

          {/* ─── LEFT: HERO BRANDING & VISUAL SHOWCASE ─── */}
          <div className="login-hero-panel">
            <img src="/login-banner.jpg" className="login-hero-bg" alt="WhatsApp Enterprise Engine" />
            <div className="login-hero-overlay" />

            <div className="login-hero-content">
              <div className="login-hero-tag">
                <Sparkles size={13} /> Enterprise WhatsApp Messaging
              </div>

              <h1 className="login-hero-headline">
                WhatsApp <span>Bulk Engine</span>
              </h1>

              <p className="login-hero-sub">
                Enterprise messaging infrastructure with isolated wallet quotas, multi-mode session dispatch, and RS256 cryptographic security.
              </p>

              <div className="login-feature-list">
                <div className="login-feature-item">
                  <div className="login-feature-icon"><Zap size={15} /></div>
                  <div>
                    <strong style={{ display: 'block', fontSize: '0.82rem' }}>Engine Mode 1 & Mode 2</strong>
                    <span style={{ fontSize: '0.74rem', opacity: 0.8 }}>Multi-session QR authentication & high-speed dispatch</span>
                  </div>
                </div>

                <div className="login-feature-item">
                  <div className="login-feature-icon"><Shield size={15} /></div>
                  <div>
                    <strong style={{ display: 'block', fontSize: '0.82rem' }}>Dedicated Wallet Quota</strong>
                    <span style={{ fontSize: '0.74rem', opacity: 0.8 }}>Guaranteed balance allocation with zero campaign interruptions</span>
                  </div>
                </div>

                <div className="login-feature-item">
                  <div className="login-feature-icon"><KeyRound size={15} /></div>
                  <div>
                    <strong style={{ display: 'block', fontSize: '0.82rem' }}>Enterprise RBAC & Email OTP</strong>
                    <span style={{ fontSize: '0.74rem', opacity: 0.8 }}>Brute-force protected password recovery with 6-digit OTP</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="login-hero-footer">
              <span>&copy; 2026 WhatsApp Bulk Platform</span>
              <span>🔒 99.9% Uptime SLA</span>
            </div>
          </div>

          {/* ─── RIGHT: AUTHENTICATION FORM ─── */}
          <div className="login-form-panel">

            {/* Header Branding */}
            <div className="login-header">
              <div className="login-logo-badge">
                <MessageSquare size={24} />
              </div>
              <h2>Welcome Back</h2>
              <p>Sign in to access your WhatsApp messaging portal</p>
            </div>

            {/* Role Tabs */}
            <div className="login-role-tabs">
              <button
                type="button"
                className={`login-role-tab ${activeRole === 'admin' ? 'active' : ''}`}
                onClick={() => {
                  setActiveRole('admin');
                  setError('');
                  setSuccessMsg('');
                }}
              >
                <Shield size={15} />
                <span>Reseller Admin</span>
              </button>

              <button
                type="button"
                className={`login-role-tab ${activeRole === 'user' ? 'active' : ''}`}
                onClick={() => {
                  setActiveRole('user');
                  setError('');
                  setSuccessMsg('');
                }}
              >
                <User size={15} />
                <span>Client / User</span>
              </button>
            </div>

            {/* Error Notification */}
            {error && (
              <div className="login-alert login-alert-error">
                <AlertCircle size={17} style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            )}

            {/* Success Notification */}
            {successMsg && (
              <div className="login-alert login-alert-success">
                <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
                <span>{successMsg}</span>
              </div>
            )}

            {/* ─── ROLE: RESELLER ADMIN LOGIN ─── */}
            {activeRole === 'admin' && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                  <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#334155' }}>
                    {adminMode === 'standard' ? 'Admin Portal Access' : 'First-Time Instance Setup'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAdminMode(adminMode === 'standard' ? 'activate' : 'standard');
                      setError('');
                      setSuccessMsg('');
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--accent-blue)',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4
                    }}
                  >
                    {adminMode === 'standard' ? (
                      <>⚡ First-Time? Enter License Key <ArrowRight size={13} /></>
                    ) : (
                      <>🔑 Standard Admin Sign In</>
                    )}
                  </button>
                </div>

                {adminMode === 'standard' ? (
                  /* Standard Admin Login Form */
                  <form onSubmit={handleAdminLogin}>
                    <div className="form-group">
                      <label>Admin Email</label>
                      <input
                        className="form-control"
                        type="email"
                        placeholder="e.g. admin@vendor.com"
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        required
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: '0.5rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <label style={{ margin: 0 }}>Admin Password</label>
                        <button
                          type="button"
                          onClick={() => {
                            setForgotUserType('admin');
                            setForgotEmail(email);
                            setForgotError('');
                            setForgotSuccessMsg('');
                            setForgotStep(1);
                            setIsForgotModalOpen(true);
                          }}
                          style={{ background: 'none', border: 'none', color: 'var(--accent-blue)', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}
                        >
                          Forgot Password?
                        </button>
                      </div>
                      <input
                        className="form-control"
                        type="password"
                        placeholder="••••••••"
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        required
                      />
                    </div>

                    <button className="btn" style={{ width: '100%', justifyContent: 'center', background: 'var(--accent-blue)', padding: '12px', marginTop: 16 }} type="submit" disabled={isLoading}>
                      {isLoading ? <><Loader2 size={16} className="wa-spin" /> Signing In Admin...</> : 'Sign In as Admin'}
                    </button>

                    <div style={{ textAlign: 'center', marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px dashed #e2e8f0' }}>
                      <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        First time logging in or need to activate a new License Key?{' '}
                        <button
                          type="button"
                          onClick={() => { setAdminMode('activate'); setError(''); }}
                          style={{ background: 'none', border: 'none', color: 'var(--accent-blue)', fontWeight: 700, cursor: 'pointer', textDecoration: 'underline' }}
                        >
                          Activate License Here
                        </button>
                      </p>
                    </div>
                  </form>
                ) : (
                  /* First-Time Setup / License Key Activation Form */
                  <form onSubmit={handleAdminActivate}>
                    <div style={{ background: 'rgba(37, 99, 235, 0.05)', border: '1px solid rgba(37, 99, 235, 0.15)', borderRadius: 12, padding: '12px 14px', marginBottom: '1.25rem' }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                        <Sparkles size={16} style={{ color: 'var(--accent-blue)', flexShrink: 0, marginTop: 2 }} />
                        <p style={{ fontSize: '0.8rem', color: '#1e293b', lineHeight: 1.4, margin: 0 }}>
                          <strong>First-Time Admin Setup:</strong> Paste the License details issued by Super Admin to activate this deployment and initialize your Admin credentials.
                        </p>
                      </div>
                    </div>

                    <div className="form-group">
                      <label>License ID (UUID)</label>
                      <input
                        className="form-control"
                        placeholder="e.g. f71400b5-648e-4fd8-a116-9b2240af92b9"
                        value={licenseId}
                        onChange={e => setLicenseId(e.target.value)}
                        required
                      />
                    </div>

                    <div className="form-group">
                      <label>Signed License Token (Key)</label>
                      <textarea
                        className="form-control"
                        rows={3}
                        placeholder="Paste your signed License Token string here..."
                        value={licenseKey}
                        onChange={e => setLicenseKey(e.target.value)}
                        required
                        style={{ fontSize: '0.8rem', fontFamily: 'monospace' }}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                      <label>Set Admin Account Password</label>
                      <input
                        className="form-control"
                        type="password"
                        placeholder="Choose a secure password (e.g. Admin@123456)"
                        value={activationAdminPassword}
                        onChange={e => setActivationAdminPassword(e.target.value)}
                        required
                      />
                    </div>

                    <button className="btn" style={{ width: '100%', justifyContent: 'center', background: 'var(--accent-green)', padding: '12px' }} type="submit" disabled={isLoading}>
                      {isLoading ? <><Loader2 size={16} className="wa-spin" /> Activating License...</> : <><KeyRound size={16} /> Activate & Sign In as Admin</>}
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* ─── ROLE: CLIENT / USER LOGIN ─── */}
            {activeRole === 'user' && (
              <form onSubmit={handleUserLogin}>
                <div style={{ background: 'rgba(5, 150, 105, 0.05)', border: '1px solid rgba(5, 150, 105, 0.15)', borderRadius: 12, padding: '12px 14px', marginBottom: '1.25rem' }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <User size={16} style={{ color: 'var(--accent-green)', flexShrink: 0 }} />
                    <p style={{ fontSize: '0.8rem', color: '#1e293b', lineHeight: 1.4, margin: 0 }}>
                      Enter the <strong>Email and Password</strong> provided to you by your Administrator to access your WhatsApp messaging station.
                    </p>
                  </div>
                </div>

                <div className="form-group">
                  <label>Client Email Address</label>
                  <input
                    className="form-control"
                    type="email"
                    placeholder="e.g. user1@client.com"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group" style={{ marginBottom: '0.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label style={{ margin: 0 }}>Password</label>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotUserType('user');
                        setForgotEmail(email);
                        setForgotError('');
                        setForgotSuccessMsg('');
                        setForgotStep(1);
                        setIsForgotModalOpen(true);
                      }}
                      style={{ background: 'none', border: 'none', color: 'var(--accent-green)', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}
                    >
                      Forgot Password?
                    </button>
                  </div>
                  <input
                    className="form-control"
                    type="password"
                    placeholder="••••••••"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    required
                  />
                </div>

                <button className="btn" style={{ width: '100%', justifyContent: 'center', background: 'var(--accent-green)', padding: '12px', marginTop: 16 }} type="submit" disabled={isLoading}>
                  {isLoading ? <><Loader2 size={16} className="wa-spin" /> Signing In...</> : 'Sign In to WhatsApp Portal'}
                </button>
              </form>
            )}

          </div>

        </div>

        {/* ─── FORGOT PASSWORD (EMAIL OTP) MODAL ─── */}
        {isForgotModalOpen && (
          <div className="wa-modal-overlay" style={{
            position: 'fixed', top: 0, left: 0, width: '100%', height: '100%',
            background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center',
            justifyContent: 'center', zIndex: 9999, padding: 20
          }}>
            <div className="card" style={{ maxWidth: 480, width: '100%', margin: 0 }}>
              <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <KeyRound style={{ color: 'var(--accent-green)' }} size={20} />
                  <span>Reset Password (Email OTP)</span>
                </div>
                <button
                  onClick={() => setIsForgotModalOpen(false)}
                  style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}
                >
                  <X size={18} />
                </button>
              </div>

              {forgotError && (
                <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid var(--accent-red)', padding: '10px 14px', borderRadius: 8, color: 'var(--accent-red)', fontSize: '0.82rem', marginTop: 14 }}>
                  {forgotError}
                </div>
              )}

              {forgotSuccessMsg && (
                <div style={{ background: 'rgba(5,150,105,0.1)', border: '1px solid var(--accent-green)', padding: '10px 14px', borderRadius: 8, color: 'var(--accent-green)', fontSize: '0.82rem', marginTop: 14 }}>
                  {forgotSuccessMsg}
                </div>
              )}



              {/* Step 1: Send OTP to Email */}
              {forgotStep === 1 && (
                <form onSubmit={handleSendForgotOtp} style={{ marginTop: 16 }}>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: 14 }}>
                    Enter your registered email address. We will send a secure 6-digit verification OTP to reset your password.
                  </p>

                  <div className="form-group">
                    <label>Account Type</label>
                    <select
                      className="form-control"
                      value={forgotUserType}
                      onChange={e => setForgotUserType(e.target.value as any)}
                    >
                      <option value="user">Client User Account</option>
                      <option value="admin">Reseller Admin Account</option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label>Registered Email</label>
                    <input
                      className="form-control"
                      type="email"
                      placeholder="e.g. yourname@domain.com"
                      value={forgotEmail}
                      onChange={e => setForgotEmail(e.target.value)}
                      required
                    />
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
                    <button type="button" className="btn btn-secondary" onClick={() => setIsForgotModalOpen(false)}>
                      Cancel
                    </button>
                    <button type="submit" className="btn" disabled={forgotLoading}>
                      {forgotLoading ? <><Loader2 size={15} className="wa-spin" /> Sending Code...</> : 'Send 6-Digit OTP'}
                    </button>
                  </div>
                </form>
              )}

              {/* Step 2: Verify OTP and Set New Password */}
              {forgotStep === 2 && (
                <form onSubmit={handleVerifyForgotOtp} style={{ marginTop: 16 }}>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: 14 }}>
                    Enter the 6-digit OTP code sent to <strong>{forgotEmail}</strong> and choose your new password.
                  </p>

                  <div className="form-group">
                    <label>6-Digit Verification Code (OTP)</label>
                    <input
                      className="form-control"
                      type="text"
                      maxLength={6}
                      placeholder="e.g. 123456"
                      value={forgotOtp}
                      onChange={e => setForgotOtp(e.target.value.replace(/\D/g, ''))}
                      style={{ fontSize: '1.2rem', fontFamily: 'monospace', letterSpacing: 6, textAlign: 'center', fontWeight: 800 }}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label>New Password</label>
                    <input
                      className="form-control"
                      type="password"
                      placeholder="Min. 6 chars, 1 uppercase, 1 number"
                      value={forgotNewPassword}
                      onChange={e => setForgotNewPassword(e.target.value)}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label>Confirm New Password</label>
                    <input
                      className="form-control"
                      type="password"
                      placeholder="Re-enter new password"
                      value={forgotConfirmPassword}
                      onChange={e => setForgotConfirmPassword(e.target.value)}
                      required
                    />
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 20 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <button
                        type="button"
                        onClick={() => { setForgotStep(1); setForgotError(''); setForgotSuccessMsg(''); }}
                        style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '0.82rem', cursor: 'pointer' }}
                      >
                        ← Re-enter Email
                      </button>
                      <span style={{ color: '#cbd5e1' }}>|</span>
                      <button
                        type="button"
                        disabled={otpResendTimer > 0 || forgotLoading}
                        onClick={() => { setForgotStep(1); setForgotError(''); setForgotSuccessMsg(''); handleSendForgotOtp({ preventDefault: () => {} } as any); }}
                        style={{ background: 'none', border: 'none', color: otpResendTimer > 0 ? 'var(--text-muted)' : 'var(--accent-green)', fontSize: '0.82rem', cursor: otpResendTimer > 0 ? 'not-allowed' : 'pointer', fontWeight: 600 }}
                      >
                        {otpResendTimer > 0 ? `Resend in ${otpResendTimer}s` : 'Resend OTP'}
                      </button>
                    </div>
                    <div style={{ display: 'flex', gap: 10 }}>
                      <button type="button" className="btn btn-secondary" onClick={() => setIsForgotModalOpen(false)}>
                        Cancel
                      </button>
                      <button type="submit" className="btn" disabled={forgotLoading}>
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

  // ─── Authenticated: Main App Workspace ──────────────────────────────
  return (
    <div className="app-container">
      {/* Top Header Bar */}
      <header className="top-bar">
        <div className="top-bar-branding">
          <div className="top-bar-logo-icon">
            <MessageSquare size={18} />
          </div>
          <div className="top-bar-title-wrap">
            <span className="top-bar-brand-name">WhatsApp Bulk Engine</span>
            <span className={`top-bar-role-badge badge-${authState.role}`}>
              {authState.role === 'admin' ? '👑 Admin' : '👤 Client'}
            </span>
          </div>
        </div>

        {/* User Session Info & Action Buttons */}
        <div className="top-bar-actions">
          <div className="top-bar-user-info">
            <div className="top-bar-user-name">
              {authState.userName || (authState.role === 'admin' ? 'Admin' : 'User')}
            </div>
            <div className="top-bar-user-email">
              {authState.userEmail}
            </div>
          </div>

          <div className="top-bar-btn-group">
            <button
              className="btn btn-secondary top-bar-btn"
              onClick={() => {
                setChangePassError('');
                setChangePassSuccess('');
                setOldPassword('');
                setNewPassword('');
                setConfirmNewPassword('');
                setIsChangePassModalOpen(true);
              }}
              title="Change Account Password"
            >
              <Lock size={12} /> <span>Password</span>
            </button>

            <button className="btn btn-secondary top-bar-btn" onClick={handleLogout} title="Sign Out">
              <LogOut size={12} /> <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main View Area */}
      <main className="main-content">
        {authState.role === 'admin' && <VendorAdminDashboard />}
        {authState.role === 'user' && <UserDashboard />}
      </main>

      {/* ─── AUTHENTICATED CHANGE PASSWORD MODAL ─── */}
      {isChangePassModalOpen && (
        <div className="wa-modal-overlay" style={{
          position: 'fixed', top: 0, left: 0, width: '100%', height: '100%',
          background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center',
          justifyContent: 'center', zIndex: 9999, padding: 20
        }}>
          <div className="card" style={{ maxWidth: 450, width: '100%', margin: 0 }}>
            <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Lock style={{ color: 'var(--accent-green)' }} size={20} />
                <span>Change Account Password</span>
              </div>
              <button
                onClick={() => setIsChangePassModalOpen(false)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            {changePassError && (
              <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid var(--accent-red)', padding: '10px 14px', borderRadius: 8, color: 'var(--accent-red)', fontSize: '0.82rem', marginTop: 14 }}>
                {changePassError}
              </div>
            )}

            {changePassSuccess && (
              <div style={{ background: 'rgba(5,150,105,0.1)', border: '1px solid var(--accent-green)', padding: '10px 14px', borderRadius: 8, color: 'var(--accent-green)', fontSize: '0.82rem', marginTop: 14 }}>
                {changePassSuccess}
              </div>
            )}

            <form onSubmit={handleChangePassword} style={{ marginTop: 16 }}>
              <div className="form-group">
                <label>Current / Old Password</label>
                <input
                  className="form-control"
                  type="password"
                  placeholder="Enter current password"
                  value={oldPassword}
                  onChange={e => setOldPassword(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label>New Password</label>
                <input
                  className="form-control"
                  type="password"
                  placeholder="Minimum 6 characters"
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label>Confirm New Password</label>
                <input
                  className="form-control"
                  type="password"
                  placeholder="Re-enter new password"
                  value={confirmNewPassword}
                  onChange={e => setConfirmNewPassword(e.target.value)}
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setIsChangePassModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn" disabled={changePassLoading}>
                  {changePassLoading ? <><Loader2 size={15} className="wa-spin" /> Updating...</> : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
