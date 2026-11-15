import React, { useState } from 'react';
import { LogIn, Loader2, AlertCircle, CheckCircle2, Eye, EyeOff, MessageSquare, KeyRound, Mail, ArrowLeft, Send } from 'lucide-react';
import api from '../services/api';

interface LoginViewProps {
  license?: any;
  onLoggedIn: (token: string, user: any, license: any) => void;
  onGoToActivation: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ license, onLoggedIn, onGoToActivation }) => {
  // Login State
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Forgot Password (Email OTP) State
  const [isForgotMode, setIsForgotMode] = useState(false);
  const [otpStep, setOtpStep] = useState<1 | 2>(1); // 1 = Enter Email, 2 = Enter OTP + New Password
  const [resetEmail, setResetEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [resetting, setResetting] = useState(false);

  // Standard Login Submit
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Please enter both email and password.');
      return;
    }

    setLoading(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const res = await api.post('/auth/login', {
        email: email.trim(),
        password
      });

      if (res.data?.token) {
        localStorage.setItem('wa_cloud_token', res.data.token);
        localStorage.setItem('wa_cloud_user', JSON.stringify(res.data.user));
        onLoggedIn(res.data.token, res.data.user, res.data.license);
      }
    } catch (err: any) {
      const msg = err.response?.data?.error || err.message || 'Invalid email or password.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  // Step 1: Send OTP to Email
  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetEmail.trim()) {
      setError('Please enter your registered email address.');
      return;
    }

    setSendingOtp(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const res = await api.post('/auth/forgot-password/send-otp', {
        email: resetEmail.trim()
      });

      setSuccessMsg(res.data?.message || `Verification code sent to ${resetEmail}. Check your inbox.`);
      setOtpStep(2);
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Failed to send OTP.');
    } finally {
      setSendingOtp(false);
    }
  };

  // Step 2: Verify OTP & Reset Password
  const handleVerifyOtpAndReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpCode.trim() || !newPassword) {
      setError('Please enter the 6-digit verification code and new password.');
      return;
    }

    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match. Please re-enter.');
      return;
    }

    setResetting(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const res = await api.post('/auth/forgot-password/verify-otp', {
        email: resetEmail.trim(),
        otp: otpCode.trim(),
        new_password: newPassword.trim()
      });

      setSuccessMsg(res.data?.message || 'Password reset successfully! You can now sign in.');
      setEmail(resetEmail.trim());
      setPassword('');
      setIsForgotMode(false);
      setOtpStep(1);
      setOtpCode('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Password reset failed.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'radial-gradient(ellipse at 50% -20%, #e0f2fe 0%, #f0fdf4 40%, #f8fafc 100%)',
      padding: '24px 16px',
      position: 'relative',
      overflow: 'hidden'
    }}>
      {/* Decorative ambient glow */}
      <div style={{
        position: 'absolute',
        width: 500,
        height: 500,
        borderRadius: '50%',
        background: 'rgba(37, 211, 102, 0.08)',
        filter: 'blur(80px)',
        top: -100,
        right: -100,
        pointerEvents: 'none'
      }} />
      <div style={{
        position: 'absolute',
        width: 400,
        height: 400,
        borderRadius: '50%',
        background: 'rgba(37, 99, 235, 0.06)',
        filter: 'blur(70px)',
        bottom: -50,
        left: -50,
        pointerEvents: 'none'
      }} />

      <div style={{
        maxWidth: 440,
        width: '100%',
        background: '#ffffff',
        borderRadius: 24,
        padding: '36px 32px',
        boxShadow: '0 20px 45px -10px rgba(15, 23, 42, 0.12), 0 8px 18px -4px rgba(15, 23, 42, 0.04)',
        border: '1px solid #e2e8f0',
        position: 'relative',
        zIndex: 10
      }}>
        {/* Brand Header */}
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
            <MessageSquare size={30} fill="currentColor" strokeWidth={1.5} />
          </div>

          <h1 style={{
            fontSize: '1.45rem',
            fontWeight: 800,
            color: '#0f172a',
            letterSpacing: '-0.025em',
            lineHeight: 1.2
          }}>
            WhatsApp Business SMS
          </h1>
          <p style={{
            fontSize: '0.84rem',
            color: '#64748b',
            marginTop: 6,
            fontWeight: 500
          }}>
            {isForgotMode
              ? (otpStep === 1 ? 'Reset Password via Email OTP' : 'Enter Verification Code')
              : 'Sign in to access your broadcast suite'}
          </p>
        </div>

        {/* Error Alert */}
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

        {/* Success Alert */}
        {successMsg && (
          <div style={{
            background: 'var(--accent-green-light)',
            border: '1px solid var(--accent-green-border)',
            borderRadius: 12,
            padding: '11px 14px',
            color: 'var(--accent-green)',
            fontSize: '0.82rem',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            marginBottom: 20
          }}>
            <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
            <span>{successMsg}</span>
          </div>
        )}

        {!isForgotMode ? (
          /* ─── STANDARD SIGN IN FORM ───────────────────────────────────────── */
          <form onSubmit={handleLogin}>
            <div className="form-group" style={{ marginBottom: 16 }}>
              <label className="form-label">Email Address</label>
              <input
                type="email"
                className="form-control"
                placeholder="name@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />
            </div>

            <div className="form-group" style={{ marginBottom: 22 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <label className="form-label" style={{ margin: 0 }}>Password</label>
                <button
                  type="button"
                  onClick={() => {
                    setIsForgotMode(true);
                    setOtpStep(1);
                    setResetEmail(email.trim());
                    setError(null);
                    setSuccessMsg(null);
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--accent-blue)',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: 0
                  }}
                >
                  Forgot Password?
                </button>
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="form-control"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  style={{ paddingRight: 42 }}
                  required
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  style={{
                    position: 'absolute',
                    right: 12,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: '#94a3b8',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 4
                  }}
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{
                width: '100%',
                padding: '12px',
                fontSize: '0.92rem',
                fontWeight: 700,
                letterSpacing: '-0.01em'
              }}
              disabled={loading}
            >
              {loading ? (
                <>
                  <Loader2 size={18} className="wa-spin" />
                  <span>Signing In...</span>
                </>
              ) : (
                <>
                  <LogIn size={18} />
                  <span>Sign In to Dashboard</span>
                </>
              )}
            </button>
          </form>
        ) : (
          /* ─── EMAIL OTP RESET FORM ────────────────────────────────────────── */
          <div>
            {otpStep === 1 ? (
              /* Step 1: Send OTP to Email */
              <form onSubmit={handleSendOtp}>
                <div className="form-group" style={{ marginBottom: 18 }}>
                  <label className="form-label">Registered Account Email</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type="email"
                      className="form-control"
                      placeholder="e.g. name@company.com"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      required
                      autoFocus
                    />
                  </div>
                  <span style={{ fontSize: '0.74rem', color: '#64748b', marginTop: 4, display: 'block' }}>
                    We will send a 6-digit security OTP to verify your identity.
                  </span>
                </div>

                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ width: '100%', padding: '12px', fontSize: '0.92rem', fontWeight: 700 }}
                  disabled={sendingOtp}
                >
                  {sendingOtp ? (
                    <>
                      <Loader2 size={18} className="wa-spin" />
                      <span>Sending Verification Code...</span>
                    </>
                  ) : (
                    <>
                      <Send size={16} />
                      <span>Send Verification Code</span>
                    </>
                  )}
                </button>
              </form>
            ) : (
              /* Step 2: Enter OTP + New Password */
              <form onSubmit={handleVerifyOtpAndReset}>
                <div className="form-group" style={{ marginBottom: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <label className="form-label" style={{ margin: 0 }}>6-Digit Email OTP</label>
                    <button
                      type="button"
                      onClick={handleSendOtp}
                      disabled={sendingOtp}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--accent-blue)',
                        fontSize: '0.74rem',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Resend Code?
                    </button>
                  </div>
                  <input
                    type="text"
                    maxLength={6}
                    className="form-control"
                    placeholder="123456"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    style={{ letterSpacing: '6px', fontSize: '1.15rem', textAlign: 'center', fontWeight: 700 }}
                    required
                    autoFocus
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 14 }}>
                  <label className="form-label">New Password</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      className="form-control"
                      placeholder="Minimum 6 characters"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      style={{ paddingRight: 40 }}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      style={{
                        position: 'absolute',
                        right: 12,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        color: '#94a3b8',
                        cursor: 'pointer',
                        padding: 0
                      }}
                    >
                      {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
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

                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ width: '100%', padding: '12px', fontSize: '0.92rem', fontWeight: 700 }}
                  disabled={resetting}
                >
                  {resetting ? (
                    <>
                      <Loader2 size={18} className="wa-spin" />
                      <span>Verifying & Updating...</span>
                    </>
                  ) : (
                    <>
                      <KeyRound size={16} />
                      <span>Reset & Save Password</span>
                    </>
                  )}
                </button>
              </form>
            )}

            <div style={{ marginTop: 16, textAlign: 'center' }}>
              <button
                type="button"
                onClick={() => {
                  setIsForgotMode(false);
                  setOtpStep(1);
                  setError(null);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#64748b',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6
                }}
              >
                <ArrowLeft size={14} />
                <span>Back to Sign In</span>
              </button>
            </div>
          </div>
        )}

        {/* Bottom Switch: Activate with License Key */}
        <div style={{ marginTop: 26, paddingTop: 18, borderTop: '1px solid #f1f5f9', textAlign: 'center' }}>
          <button
            type="button"
            onClick={onGoToActivation}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--accent-blue)',
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6
            }}
          >
            <span>Activate with Enterprise License Key &rarr;</span>
          </button>
        </div>

        {/* Footer */}
        <div style={{
          marginTop: 20,
          paddingTop: 12,
          textAlign: 'center',
          fontSize: '0.75rem',
          color: '#94a3b8'
        }}>
          © {new Date().getFullYear()} <strong style={{ color: '#64748b' }}>Logic First Technologies</strong>. All rights reserved.
        </div>
      </div>
    </div>
  );
};
