import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  Users, UserPlus, Shield, RefreshCw, BarChart2, CheckCircle2,
  Copy, KeyRound, Search, Edit3, X, AlertCircle, Sparkles, Check, Lock, ShieldAlert,
  History, Calendar, Clock, PlusCircle, Layers, Hourglass
} from 'lucide-react';
import { ActivationView } from './ActivationView';
import { LicenseBlockedView } from './LicenseBlockedView';

const VENDOR_URL = (import.meta.env.VITE_VENDOR_URL || import.meta.env.VITE_API_URL || 'http://localhost:5001').replace(/\/+$/, '');

export const VendorAdminDashboard: React.FC = () => {
  const [token, setToken] = useState<string>(localStorage.getItem('vendor_admin_token') || '');
  const [users, setUsers] = useState<any[]>([]);
  const [licenseLimits, setLicenseLimits] = useState<any>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [showActivation, setShowActivation] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // License Blocked / Suspended / Revoked state
  const [blockedLicense, setBlockedLicense] = useState<{
    isBlocked: boolean;
    status: string;
    message: string;
    licenseId?: string;
  } | null>(null);

  // New user form states
  const [name, setName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userPassword, setUserPassword] = useState('');
  const [quotaAllocated, setQuotaAllocated] = useState(500);
  const [validityDays, setValidityDays] = useState(140);
  const [isCreating, setIsCreating] = useState(false);

  // Newly created user credential modal/card state
  const [latestCreatedUser, setLatestCreatedUser] = useState<{
    name: string;
    email: string;
    password: string;
    quota: number;
    validity_days: number;
    expires_at?: string;
  } | null>(null);

  // Quota & Validity Edit/Recharge Modal state
  const [rechargeModalUser, setRechargeModalUser] = useState<any | null>(null);
  const [rechargeQuotaValue, setRechargeQuotaValue] = useState<number>(500);
  const [rechargeValidityDays, setRechargeValidityDays] = useState<number>(140);
  const [isRecharging, setIsRecharging] = useState(false);

  // User Quota History Modal state
  const [historyUser, setHistoryUser] = useState<any | null>(null);
  const [userHistoryList, setUserHistoryList] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    if (token) {
      fetchUsers();
    }
  }, [token]);

  const fetchUsers = async () => {
    try {
      setError('');
      const res = await axios.get(`${VENDOR_URL}/admin/users`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setUsers(res.data.users || []);
      setLicenseLimits(res.data.license_limits || null);
      setBlockedLicense(null);
    } catch (err: any) {
      if (
        err.response?.status === 403 &&
        (err.response?.data?.blocked || err.response?.data?.license_status || err.response?.data?.error?.toLowerCase().includes('license'))
      ) {
        setBlockedLicense({
          isBlocked: true,
          status: err.response?.data?.license_status || 'revoked',
          message: err.response?.data?.error || 'Instance license has been revoked or suspended by Super Admin.',
          licenseId: err.response?.data?.license_id
        });
      } else if (err.response?.status === 401) {
        localStorage.removeItem('vendor_admin_token');
        window.location.reload();
      } else {
        setError(err.response?.data?.error || 'Failed to fetch user list');
      }
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !userEmail.trim() || !userPassword.trim()) {
      setError('Please fill in all fields (Name, Email, Password)');
      return;
    }

    setIsCreating(true);
    setError('');
    setMessage('');

    try {
      const res = await axios.post(
        `${VENDOR_URL}/admin/users`,
        {
          name: name.trim(),
          email: userEmail.trim(),
          password: userPassword.trim(),
          sms_quota_allocated: Number(quotaAllocated),
          validity_days: Number(validityDays)
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      setLatestCreatedUser({
        name: name.trim(),
        email: userEmail.trim(),
        password: userPassword.trim(),
        quota: Number(quotaAllocated),
        validity_days: Number(validityDays),
        expires_at: res.data?.user?.expires_at
      });

      setMessage(`User account "${res.data.user.name}" created successfully with ${validityDays} days validity!`);
      setName('');
      setUserEmail('');
      setUserPassword('');
      setQuotaAllocated(500);
      setValidityDays(140);
      setIsCreating(false);
      fetchUsers();
    } catch (err: any) {
      setIsCreating(false);
      setError(err.response?.data?.error || 'Failed to create user account');
    }
  };

  const handleToggleUserStatus = async (userId: number, currentStatus: string) => {
    try {
      const nextStatus = currentStatus === 'active' ? 'suspended' : 'active';
      await axios.patch(
        `${VENDOR_URL}/admin/users/${userId}`,
        { status: nextStatus },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      fetchUsers();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to update user status');
    }
  };

  const openRechargeModal = (user: any) => {
    setRechargeModalUser(user);
    setRechargeQuotaValue(user.sms_quota_allocated || 500);
    setRechargeValidityDays(user.validity_days || 140);
  };

  const handleRechargeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rechargeModalUser) return;
    setIsRecharging(true);
    try {
      await axios.patch(
        `${VENDOR_URL}/admin/users/${rechargeModalUser.id}`,
        {
          sms_quota_allocated: Number(rechargeQuotaValue),
          validity_days: Number(rechargeValidityDays)
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setRechargeModalUser(null);
      fetchUsers();
      setMessage(`Updated credits for ${rechargeModalUser.name}: ${rechargeQuotaValue} SMS with ${rechargeValidityDays} days validity`);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to update quota & validity');
    } finally {
      setIsRecharging(false);
    }
  };

  const openUserHistoryModal = async (user: any) => {
    setHistoryUser(user);
    setHistoryLoading(true);
    try {
      const res = await axios.get(`${VENDOR_URL}/admin/users/${user.id}/quota-history`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setUserHistoryList(res.data.history || []);
    } catch (err: any) {
      setUserHistoryList([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 3000);
  };

  if (blockedLicense?.isBlocked) {
    return (
      <LicenseBlockedView
        licenseStatus={blockedLicense.status}
        licenseId={blockedLicense.licenseId}
        errorMessage={blockedLicense.message}
        role="admin"
        onStatusRefreshed={() => {
          setBlockedLicense(null);
          fetchUsers();
        }}
        onLogout={() => {
          localStorage.removeItem('vendor_admin_token');
          window.location.reload();
        }}
      />
    );
  }

  if (showActivation) {
    return (
      <div style={{ maxWidth: 600, margin: '2rem auto' }}>
        <button
          className="btn btn-secondary"
          onClick={() => setShowActivation(false)}
          style={{ marginBottom: 16 }}
        >
          ← Back to Admin Console
        </button>
        <ActivationView onActivated={() => { setShowActivation(false); fetchUsers(); }} />
      </div>
    );
  }

  const masterQuota = licenseLimits?.sms_quota_total || 1000;
  const totalUsedSMS = users.reduce((acc, u) => acc + (Number(u.sms_quota_used) || 0), 0);
  const totalAllocatedSMS = users.reduce((acc, u) => acc + (Number(u.sms_quota_allocated) || 0), 0);
  const availableToAssignSMS = Math.max(0, masterQuota - totalAllocatedSMS);

  const filteredUsers = users.filter(u =>
    u.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    u.email?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div>
      {/* Top Header & Quick Actions */}
      <div className="workstation-header">
        <div>
          <h2 className="workstation-title">
            <Shield style={{ color: 'var(--accent-blue)', flexShrink: 0 }} size={24} /> 
            <span>Reseller Admin Control Center</span>
          </h2>
          <p className="workstation-sub">
            Create client user accounts, provide login IDs/passwords, and allocate dedicated message quotas.
          </p>
        </div>

        <div className="workstation-header-actions">
          <button className="btn btn-secondary" onClick={() => setShowActivation(true)} style={{ fontSize: '0.82rem' }}>
            <KeyRound size={14} /> Update License Key
          </button>
          <button className="btn btn-secondary" onClick={fetchUsers} style={{ fontSize: '0.82rem' }}>
            <RefreshCw size={14} /> Refresh Data
          </button>
        </div>
      </div>

      {error && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(239,68,68,0.1)', border: '1px solid var(--accent-red)', padding: '12px 16px', borderRadius: 12, color: 'var(--accent-red)', fontSize: '0.85rem', marginBottom: 16 }}>
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <div>{error}</div>
        </div>
      )}

      {message && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(5,150,105,0.1)', border: '1px solid var(--accent-green)', padding: '12px 16px', borderRadius: 12, color: 'var(--accent-green)', fontSize: '0.85rem', marginBottom: 16 }}>
          <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
          <div>{message}</div>
        </div>
      )}

      {/* ─── CREDENTIALS SHARE BANNER WHEN A USER IS CREATED ─── */}
      {latestCreatedUser && (
        <div style={{ background: '#ffffff', border: '2px solid var(--accent-green)', borderRadius: 16, padding: '1.5rem', marginBottom: '1.75rem', boxShadow: '0 10px 25px rgba(5, 150, 105, 0.1)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles style={{ color: 'var(--accent-green)' }} size={20} />
              <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                Client Account Created Successfully!
              </h3>
            </div>
            <button
              onClick={() => setLatestCreatedUser(null)}
              style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}
            >
              <X size={18} />
            </button>
          </div>

          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: 14 }}>
            Provide these credentials to your client so they can log in via the <strong>Client / User Login</strong> option:
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, background: '#f8fafc', padding: 14, borderRadius: 12, border: '1px solid #e2e8f0', marginBottom: 16 }}>
            <div>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Client Name</span>
              <div style={{ fontWeight: 700, color: '#0f172a' }}>{latestCreatedUser.name}</div>
            </div>
            <div>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Login Email</span>
              <div style={{ fontWeight: 700, color: 'var(--accent-blue)' }}>{latestCreatedUser.email}</div>
            </div>
            <div>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Password</span>
              <div style={{ fontWeight: 700, color: 'var(--accent-green)', fontFamily: 'monospace' }}>{latestCreatedUser.password}</div>
            </div>
            <div>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>SMS Quota</span>
              <div style={{ fontWeight: 700, color: '#0f172a' }}>{latestCreatedUser.quota} Messages</div>
            </div>
          </div>

          <button
            className="btn"
            style={{ width: '100%', justifyContent: 'center', background: 'var(--accent-green)', padding: '10px 16px' }}
            onClick={() => {
              const shareText = `*WhatsApp Bulk Portal Credentials*\n👤 Name: ${latestCreatedUser.name}\n📧 Email: ${latestCreatedUser.email}\n🔑 Password: ${latestCreatedUser.password}\n📊 SMS Quota: ${latestCreatedUser.quota}\n🌐 Portal: ${window.location.origin}`;
              copyToClipboard(shareText, 'latest-user');
            }}
          >
            {copiedId === 'latest-user' ? (
              <><Check size={16} /> Credentials Copied to Clipboard!</>
            ) : (
              <><Copy size={16} /> Copy Credentials to Share with Client (WhatsApp / Email)</>
            )}
          </button>
        </div>
      )}

      {/* ─── OVERVIEW STAT CARDS (OPTION 1 DEDICATED RESERVATION MODEL) ─── */}
      <div className="grid-3" style={{ marginBottom: 24 }}>
        <div className="stat-box">
          <div className="stat-label">Active Users / Max License Cap</div>
          <div className="stat-value">{users.length} / {licenseLimits?.max_users || 5}</div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 4 }}>
            {Math.max(0, (licenseLimits?.max_users || 5) - users.length)} user slots remaining
          </div>
        </div>

        <div className="stat-box">
          <div className="stat-label">Master License SMS Quota</div>
          <div className="stat-value" style={{ color: 'var(--accent-blue)' }}>{masterQuota.toLocaleString()}</div>
          <div style={{ fontSize: '0.75rem', color: availableToAssignSMS > 0 ? 'var(--accent-green)' : 'var(--accent-red)', marginTop: 4, fontWeight: 600 }}>
            {availableToAssignSMS.toLocaleString()} SMS available to assign to clients
          </div>
        </div>

        <div className="stat-box">
          <div className="stat-label">Dedicated User Allocation</div>
          <div className="stat-value" style={{ color: 'var(--accent-green)' }}>{totalAllocatedSMS.toLocaleString()}</div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 4 }}>
            Actually sent by clients: <strong>{totalUsedSMS.toLocaleString()}</strong> SMS
          </div>
        </div>
      </div>

      {/* ─── CREATE USER & LICENSE DETAILS ─── */}
      <div className="grid-2" style={{ marginBottom: 24 }}>
        {/* Create User Form */}
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="card-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <UserPlus style={{ color: 'var(--accent-green)' }} size={20} /> Provision New Client Account
            </span>
          </div>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginBottom: 16 }}>
            Create login credentials for a new client. Allocated quota is permanently reserved for the client's wallet.
          </p>

          <form onSubmit={handleCreateUser}>
            <div className="form-group">
              <label>Client Full Name</label>
              <input
                className="form-control"
                placeholder="e.g. John Doe / Acme Corp"
                value={name}
                onChange={e => setName(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label>Client Login Email</label>
              <input
                className="form-control"
                type="email"
                placeholder="e.g. client@company.com"
                value={userEmail}
                onChange={e => setUserEmail(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label>Initial Login Password</label>
              <input
                className="form-control"
                type="text"
                placeholder="e.g. Client@123456"
                value={userPassword}
                onChange={e => setUserPassword(e.target.value)}
                required
              />
            </div>

            <div className="form-group" style={{ marginBottom: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label style={{ margin: 0 }}>Allocated SMS Quota</label>
                <span style={{ fontSize: '0.75rem', color: availableToAssignSMS > 0 ? 'var(--accent-green)' : 'var(--accent-red)', fontWeight: 600 }}>
                  Available: {availableToAssignSMS.toLocaleString()} SMS
                </span>
              </div>
              <input
                className="form-control"
                type="number"
                min="1"
                max={availableToAssignSMS > 0 ? availableToAssignSMS : undefined}
                placeholder="e.g. 500"
                value={quotaAllocated}
                onChange={e => setQuotaAllocated(Number(e.target.value))}
                required
              />
            </div>

            {/* Validity Duration Preset Selector */}
            <div className="form-group" style={{ marginBottom: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <label style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Calendar size={14} style={{ color: 'var(--accent-blue)' }} /> Plan Validity Duration
                </label>
                <span style={{ fontSize: '0.75rem', color: 'var(--accent-blue)', fontWeight: 700 }}>
                  {validityDays} Days (~{Math.round(validityDays / 30)} Months)
                </span>
              </div>

              {/* Quick Preset Buttons */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                {[10, 30, 60, 90, 140, 180, 365].map(d => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setValidityDays(d)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 8,
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: validityDays === d ? '2px solid var(--accent-blue)' : '1px solid #e2e8f0',
                      background: validityDays === d ? 'rgba(37,99,235,0.1)' : '#ffffff',
                      color: validityDays === d ? 'var(--accent-blue)' : '#475569'
                    }}
                  >
                    {d === 140 ? '⭐ 140 Days' : `${d} Days`}
                  </button>
                ))}
              </div>

              <input
                className="form-control"
                type="number"
                min="1"
                max="3650"
                placeholder="Or enter custom days (e.g. 140)"
                value={validityDays}
                onChange={e => setValidityDays(Number(e.target.value))}
                required
              />
            </div>

            <button
              className="btn"
              style={{ width: '100%', justifyContent: 'center', background: 'var(--accent-green)' }}
              type="submit"
              disabled={isCreating}
            >
              {isCreating ? 'Creating Client Account...' : <><UserPlus size={16} /> Create Client Account</>}
            </button>
          </form>
        </div>

        {/* License & Allowed Modes Overview */}
        <div className="card" style={{ marginBottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div className="card-title">
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <BarChart2 style={{ color: 'var(--accent-purple)' }} size={20} /> Deployment License Status
              </span>
            </div>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginBottom: 16 }}>
              Central license parameters synced via periodic phone-home checks.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Max Client Users Allowed:</span>
                <strong>{licenseLimits?.max_users || 5} Users</strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Master SMS Quota Limit:</span>
                <strong>{licenseLimits?.sms_quota_total || 1000} Messages</strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Allowed Engines:</span>
                <span style={{ fontWeight: 700, color: 'var(--accent-green)' }}>
                  {licenseLimits?.allowed_modes?.filter((m: string) => m.toLowerCase() !== 'mode3').map((m: string) => m.toUpperCase()).join(' & ') || 'MODE1 & MODE2'}
                </span>
              </div>
            </div>
          </div>

          <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px dashed #e2e8f0' }}>
            <button
              className="btn btn-secondary"
              style={{ width: '100%', justifyContent: 'center', fontSize: '0.85rem' }}
              onClick={() => setShowActivation(true)}
            >
              <KeyRound size={14} /> Enter New / Upgraded License Key
            </button>
          </div>
        </div>
      </div>

      {/* ─── USERS MANAGEMENT TABLE ─── */}
      <div className="card">
        <div className="card-title" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Users style={{ color: 'var(--accent-blue)' }} size={20} />
            <span>Manage Provisioned Clients ({users.length})</span>
          </div>

          {/* Search Box */}
          <div style={{ position: 'relative', width: '100%', maxWidth: 260 }}>
            <input
              className="form-control"
              placeholder="Search client name or email..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              style={{ paddingLeft: 32, padding: '7px 12px 7px 32px', fontSize: '0.82rem' }}
            />
            <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          </div>
        </div>

        <div className="table-responsive">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Client Name & Email</th>
                <th>Allocated Quota</th>
                <th>Used / Left</th>
                <th>Plan Validity & Expiry</th>
                <th>Status</th>
                <th>Manage & Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>
                    {searchQuery ? 'No client accounts found matching your search.' : 'No clients created yet. Provision your first client above.'}
                  </td>
                </tr>
              ) : (
                filteredUsers.map(u => (
                  <tr key={u.id}>
                    <td>#{u.id}</td>
                    <td>
                      <div style={{ fontWeight: 700, color: '#0f172a' }}>{u.name}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{u.email}</div>
                    </td>

                    <td>
                      <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>{u.sms_quota_allocated?.toLocaleString()} SMS</span>
                    </td>

                    <td>
                      <div>Used: <strong>{u.sms_quota_used || 0}</strong></div>
                      <div style={{ color: 'var(--accent-green)', fontWeight: 700, fontSize: '0.8rem' }}>
                        Left: {Math.max(0, (u.sms_quota_allocated || 0) - (u.sms_quota_used || 0))}
                      </div>
                    </td>

                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Calendar size={13} style={{ color: 'var(--accent-blue)' }} />
                        <span style={{ fontWeight: 700, fontSize: '0.82rem' }}>{u.validity_days || 30} Days</span>
                      </div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 2 }}>
                        Exp: {u.expires_at ? new Date(u.expires_at).toLocaleDateString() : 'N/A'}
                      </div>
                    </td>

                    <td>
                      <span className={`badge badge-${u.status}`}>
                        {u.status}
                      </span>
                    </td>

                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          className="btn btn-secondary"
                          style={{ padding: '5px 9px', fontSize: '0.76rem' }}
                          title="Recharge SMS Quota & Extend Plan Validity"
                          onClick={() => openRechargeModal(u)}
                        >
                          <PlusCircle size={13} style={{ verticalAlign: 'middle', marginRight: 3, color: 'var(--accent-green)' }} /> Recharge
                        </button>

                        <button
                          className="btn btn-secondary"
                          style={{ padding: '5px 9px', fontSize: '0.76rem' }}
                          title="View Quota & Validity Assignment Log"
                          onClick={() => openUserHistoryModal(u)}
                        >
                          <History size={13} style={{ verticalAlign: 'middle', marginRight: 3 }} /> History
                        </button>

                        <button
                          className={`btn ${u.status === 'active' ? 'btn-danger' : 'btn'}`}
                          style={{ padding: '5px 9px', fontSize: '0.76rem' }}
                          onClick={() => handleToggleUserStatus(u.id, u.status)}
                        >
                          {u.status === 'active' ? 'Suspend' : 'Active'}
                        </button>

                        <button
                          className="btn btn-secondary"
                          style={{ padding: '5px 8px', fontSize: '0.76rem' }}
                          onClick={() => {
                            const text = `Client: ${u.name}\nEmail: ${u.email}\nQuota: ${u.sms_quota_allocated} SMS\nValidity: ${u.validity_days || 30} Days (Expires: ${u.expires_at ? new Date(u.expires_at).toLocaleDateString() : 'N/A'})\nPortal: ${window.location.origin}`;
                            copyToClipboard(text, `user-${u.id}`);
                          }}
                          title="Copy Client Info"
                        >
                          {copiedId === `user-${u.id}` ? <Check size={13} /> : <Copy size={13} />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ─── RECHARGE SMS & EXTEND VALIDITY MODAL ─── */}
      {rechargeModalUser && (
        <div className="wa-modal-overlay">
          <div className="wa-modal-card" style={{ maxWidth: 500 }}>
            <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <PlusCircle style={{ color: 'var(--accent-green)' }} size={20} />
                <span>Recharge & Extend Validity ({rechargeModalUser.name})</span>
              </div>
              <button onClick={() => setRechargeModalUser(null)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleRechargeSubmit} style={{ marginTop: 16 }}>
              <div className="form-group" style={{ marginBottom: 14 }}>
                <label>Total SMS Quota Balance</label>
                <input
                  type="number"
                  className="form-control"
                  min="0"
                  value={rechargeQuotaValue}
                  onChange={e => setRechargeQuotaValue(Number(e.target.value))}
                  required
                />
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  Current allocated: {rechargeModalUser.sms_quota_allocated} SMS (Used: {rechargeModalUser.sms_quota_used})
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: 20 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                  <Calendar size={14} style={{ color: 'var(--accent-blue)' }} /> Plan Validity Duration (Days)
                </label>

                {/* Preset Pills */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                  {[10, 30, 60, 90, 140, 180, 365].map(d => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setRechargeValidityDays(d)}
                      style={{
                        padding: '4px 9px',
                        borderRadius: 8,
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        border: rechargeValidityDays === d ? '2px solid var(--accent-blue)' : '1px solid #e2e8f0',
                        background: rechargeValidityDays === d ? 'rgba(37,99,235,0.1)' : '#ffffff',
                        color: rechargeValidityDays === d ? 'var(--accent-blue)' : '#475569'
                      }}
                    >
                      {d === 140 ? '⭐ 140 Days' : `${d} Days`}
                    </button>
                  ))}
                </div>

                <input
                  type="number"
                  className="form-control"
                  min="1"
                  max="3650"
                  value={rechargeValidityDays}
                  onChange={e => setRechargeValidityDays(Number(e.target.value))}
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, borderTop: '1px solid var(--border-color)', paddingTop: 14 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setRechargeModalUser(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn" disabled={isRecharging} style={{ background: 'var(--accent-green)' }}>
                  {isRecharging ? 'Saving...' : 'Confirm Recharge'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── USER SMS & VALIDITY AUDIT HISTORY MODAL ─── */}
      {historyUser && (
        <div className="wa-modal-overlay">
          <div className="wa-modal-card" style={{ maxWidth: 800 }}>
            <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <History style={{ color: 'var(--accent-blue)' }} size={22} />
                <div>
                  <span style={{ fontWeight: 800 }}>SMS Quota & Validity Assignment Log</span>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 'normal' }}>
                    Client: {historyUser.name} ({historyUser.email})
                  </div>
                </div>
              </div>
              <button onClick={() => setHistoryUser(null)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <div style={{ marginTop: 16 }}>
              {historyLoading ? (
                <div style={{ textAlign: 'center', padding: '3rem 0', color: 'var(--text-muted)' }}>
                  <div>Loading assignment history...</div>
                </div>
              ) : userHistoryList.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '3rem 0', color: 'var(--text-muted)' }}>
                  <History size={32} style={{ margin: '0 auto 8px', opacity: 0.5 }} />
                  <div>No historical assignment records found for this user.</div>
                </div>
              ) : (
                <div className="table-responsive">
                  <table className="wa-table" style={{ width: '100%', fontSize: '0.84rem' }}>
                    <thead>
                      <tr>
                        <th>Date & Time</th>
                        <th>Action</th>
                        <th>SMS Assigned</th>
                        <th>New Total Quota</th>
                        <th>Validity Period</th>
                        <th>Expiry Date</th>
                        <th>Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {userHistoryList.map(item => (
                        <tr key={item.id}>
                          <td style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                            <Clock size={12} style={{ display: 'inline', marginRight: 4 }} />
                            {new Date(item.created_at).toLocaleString()}
                          </td>
                          <td>
                            <span style={{
                              padding: '2px 7px',
                              borderRadius: 8,
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              textTransform: 'uppercase',
                              background: item.action_type === 'created' ? 'rgba(5,150,105,0.1)' : item.action_type === 'recharged' ? 'rgba(37,99,235,0.1)' : 'rgba(217,119,6,0.1)',
                              color: item.action_type === 'created' ? 'var(--accent-green)' : item.action_type === 'recharged' ? 'var(--accent-blue)' : 'var(--accent-amber)'
                            }}>
                              {item.action_type}
                            </span>
                          </td>
                          <td style={{ fontWeight: 800, color: item.sms_assigned > 0 ? 'var(--accent-green)' : 'inherit' }}>
                            {item.sms_assigned > 0 ? `+${item.sms_assigned.toLocaleString()}` : item.sms_assigned} SMS
                          </td>
                          <td style={{ fontWeight: 700 }}>
                            {item.new_allocated?.toLocaleString()} SMS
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
                            {item.reason || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid var(--border-color)', paddingTop: 14, marginTop: 16 }}>
              <button className="btn" onClick={() => setHistoryUser(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
