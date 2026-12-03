import React, { useState, useEffect } from 'react';
import {
  X,
  Settings,
  Server,
  Database,
  Globe,
  Sliders,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Save,
  Radio,
  FileCode2
} from 'lucide-react';
import api from '../services/api';

interface SystemSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SystemSettingsModal: React.FC<SystemSettingsModalProps> = ({ isOpen, onClose }) => {
  const [activeTab, setActiveTab] = useState<'server' | 'database' | 'meta' | 'erp'>('server');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [testLoading, setTestLoading] = useState(false);

  // Form State
  const [formData, setFormData] = useState<any>({
    PORT: 7050,
    HOST: '0.0.0.0',
    SUPER_ADMIN_SERVER_URL: 'https://whatsapp-bulk-sms-project-rt6m.vercel.app',
    DB_ENGINE: 'sqlite',
    SQLITE_PATH: './data/wa_cloud.sqlite',
    DB_HOST: 'localhost',
    DB_PORT: 3306,
    DB_USER: 'root',
    DB_PASSWORD: '',
    DB_NAME: 'wa_cloud_standalone',
    WA_BUSINESS_URL: 'https://graph.facebook.com',
    WA_BUSINESS_VERSION: 'v21.0',
    WEBHOOK_VERIFY_TOKEN: 'wa_cloud_webhook_verify_token_2026',
    META_APP_ID: '',
    META_APP_SECRET: '',
    META_CONFIG_ID: '',
    DEFAULT_COUNTRY_CODE: '91',
    AUTO_PREFIX_COUNTRY_CODE: true,
    MAX_FILE_SIZE_MB: 50,
    ALLOW_ERP_WITHOUT_AUTH: true,
    OFFLINE_GRACE_DAYS: 5
  });

  useEffect(() => {
    if (isOpen) {
      loadSettings();
    }
  }, [isOpen]);

  const loadSettings = async () => {
    setLoading(true);
    setTestResult(null);
    try {
      const res = await api.get('/system/config');
      if (res.data?.config) {
        setFormData(res.data.config);
      }
    } catch (err: any) {
      console.warn('Could not load system config from backend, using defaults:', err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setTestResult(null);
    try {
      const res = await api.put('/system/config', formData);
      setTestResult({
        type: 'success',
        msg: res.data?.message || 'Configuration saved successfully to app-config.json'
      });
    } catch (err: any) {
      setTestResult({
        type: 'error',
        msg: err.response?.data?.error || err.message || 'Failed to save configuration'
      });
    } finally {
      setSaving(false);
    }
  };

  const testSuperAdmin = async () => {
    setTestLoading(true);
    setTestResult(null);
    try {
      const res = await api.post('/system/test-super-admin', {
        url: formData.SUPER_ADMIN_SERVER_URL
      });
      setTestResult({
        type: 'success',
        msg: res.data?.message || 'Connected to Super Admin successfully!'
      });
    } catch (err: any) {
      setTestResult({
        type: 'error',
        msg: err.response?.data?.message || err.message || 'Super Admin unreachable'
      });
    } finally {
      setTestLoading(false);
    }
  };

  const testDatabase = async () => {
    setTestLoading(true);
    setTestResult(null);
    try {
      const res = await api.post('/system/test-db');
      setTestResult({
        type: 'success',
        msg: res.data?.message || 'Database connection operational!'
      });
    } catch (err: any) {
      setTestResult({
        type: 'error',
        msg: err.response?.data?.message || err.message || 'Database connection test failed'
      });
    } finally {
      setTestLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(15, 23, 42, 0.55)',
      backdropFilter: 'blur(3px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 9999,
      padding: 16
    }}>
      <div style={{
        background: '#ffffff',
        borderRadius: 12,
        width: '100%',
        maxWidth: 720,
        boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
        display: 'flex',
        flexDirection: 'column',
        maxHeight: '90vh',
        overflow: 'hidden',
        border: '1px solid #e2e8f0'
      }}>
        {/* Modal Header */}
        <div style={{
          padding: '16px 20px',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: '#f8fafc'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: '#eff6ff',
              color: '#2563eb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Settings size={18} />
            </div>
            <div>
              <div style={{ fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
                System Runtime Configuration
              </div>
              <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                Configure ports, Super Admin licensing, database, and ERP rules without recompiling.
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              color: '#94a3b8',
              padding: 4,
              borderRadius: 6
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Tabs */}
        <div style={{
          display: 'flex',
          borderBottom: '1px solid #e2e8f0',
          padding: '0 16px',
          background: '#ffffff',
          gap: 6
        }}>
          {[
            { id: 'server', label: 'Server & Licensing', icon: <Server size={14} /> },
            { id: 'database', label: 'Database (SQLite/MySQL)', icon: <Database size={14} /> },
            { id: 'meta', label: 'Meta Cloud API', icon: <Globe size={14} /> },
            { id: 'erp', label: 'ERP & Defaults', icon: <Sliders size={14} /> }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => { setActiveTab(tab.id as any); setTestResult(null); }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '10px 14px',
                border: 'none',
                background: 'transparent',
                borderBottom: activeTab === tab.id ? '2px solid #2563eb' : '2px solid transparent',
                color: activeTab === tab.id ? '#2563eb' : '#64748b',
                fontWeight: activeTab === tab.id ? 700 : 500,
                fontSize: '0.82rem',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflowY: 'auto' }}>
          <div style={{ padding: 20, flex: 1 }}>
            {loading ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 40, gap: 10 }}>
                <Loader2 size={24} className="wa-spin" color="#2563eb" />
                <span style={{ fontSize: '0.84rem', color: '#64748b' }}>Loading configuration...</span>
              </div>
            ) : (
              <>
                {/* ─── TAB 1: SERVER & LICENSING ─────────────────────────── */}
                {activeTab === 'server' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                      <div>
                        <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                          HTTP Port
                        </label>
                        <input
                          type="number"
                          className="input-field"
                          value={formData.PORT}
                          onChange={(e) => setFormData({ ...formData, PORT: Number(e.target.value) })}
                          required
                        />
                        <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: 2 }}>
                          Default: 7050 (Recommended safe port)
                        </div>
                      </div>

                      <div>
                        <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                          Offline Grace Period (Days)
                        </label>
                        <input
                          type="number"
                          className="input-field"
                          value={formData.OFFLINE_GRACE_DAYS}
                          onChange={(e) => setFormData({ ...formData, OFFLINE_GRACE_DAYS: Number(e.target.value) })}
                          required
                        />
                        <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: 2 }}>
                          Allowed operating days when offline (Default: 5)
                        </div>
                      </div>
                    </div>

                    <div>
                      <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                        Super Admin Server URL
                      </label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          type="text"
                          className="input-field"
                          value={formData.SUPER_ADMIN_SERVER_URL}
                          onChange={(e) => setFormData({ ...formData, SUPER_ADMIN_SERVER_URL: e.target.value })}
                          required
                        />
                        <button
                          type="button"
                          onClick={testSuperAdmin}
                          disabled={testLoading}
                          style={{
                            background: '#f8fafc',
                            border: '1px solid #cbd5e1',
                            borderRadius: 6,
                            padding: '0 12px',
                            fontSize: '0.78rem',
                            fontWeight: 600,
                            color: '#0f172a',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {testLoading ? 'Pinging...' : 'Test URL'}
                        </button>
                      </div>
                      <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: 2 }}>
                        Central server for license verification and quota management.
                      </div>
                    </div>
                  </div>
                )}

                {/* ─── TAB 2: DATABASE SETTINGS ──────────────────────────── */}
                {activeTab === 'database' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div>
                      <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 6 }}>
                        Database Engine
                      </label>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        <label style={{
                          border: '1px solid',
                          borderColor: formData.DB_ENGINE === 'sqlite' ? '#2563eb' : '#cbd5e1',
                          background: formData.DB_ENGINE === 'sqlite' ? '#eff6ff' : '#f8fafc',
                          padding: '10px 14px',
                          borderRadius: 8,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10
                        }}>
                          <input
                            type="radio"
                            name="DB_ENGINE"
                            value="sqlite"
                            checked={formData.DB_ENGINE === 'sqlite'}
                            onChange={() => setFormData({ ...formData, DB_ENGINE: 'sqlite' })}
                          />
                          <div>
                            <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0f172a' }}>
                              SQLite (Embedded)
                            </div>
                            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                              Zero configuration. Recommended for single-client PCs.
                            </div>
                          </div>
                        </label>

                        <label style={{
                          border: '1px solid',
                          borderColor: formData.DB_ENGINE === 'mysql' ? '#2563eb' : '#cbd5e1',
                          background: formData.DB_ENGINE === 'mysql' ? '#eff6ff' : '#f8fafc',
                          padding: '10px 14px',
                          borderRadius: 8,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10
                        }}>
                          <input
                            type="radio"
                            name="DB_ENGINE"
                            value="mysql"
                            checked={formData.DB_ENGINE === 'mysql'}
                            onChange={() => setFormData({ ...formData, DB_ENGINE: 'mysql' })}
                          />
                          <div>
                            <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0f172a' }}>
                              MySQL / MariaDB
                            </div>
                            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                              External database server on port 3306.
                            </div>
                          </div>
                        </label>
                      </div>
                    </div>

                    {formData.DB_ENGINE === 'sqlite' ? (
                      <div>
                        <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                          SQLite Storage File Path
                        </label>
                        <input
                          type="text"
                          className="input-field"
                          value={formData.SQLITE_PATH}
                          onChange={(e) => setFormData({ ...formData, SQLITE_PATH: e.target.value })}
                        />
                        <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: 2 }}>
                          Automatically creates the database file if it does not exist.
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        <div>
                          <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 2 }}>Host</label>
                          <input
                            type="text"
                            className="input-field"
                            value={formData.DB_HOST}
                            onChange={(e) => setFormData({ ...formData, DB_HOST: e.target.value })}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 2 }}>Port</label>
                          <input
                            type="number"
                            className="input-field"
                            value={formData.DB_PORT}
                            onChange={(e) => setFormData({ ...formData, DB_PORT: Number(e.target.value) })}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 2 }}>User</label>
                          <input
                            type="text"
                            className="input-field"
                            value={formData.DB_USER}
                            onChange={(e) => setFormData({ ...formData, DB_USER: e.target.value })}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 2 }}>Password</label>
                          <input
                            type="password"
                            className="input-field"
                            value={formData.DB_PASSWORD}
                            onChange={(e) => setFormData({ ...formData, DB_PASSWORD: e.target.value })}
                          />
                        </div>
                        <div style={{ gridColumn: 'span 2' }}>
                          <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 2 }}>Database Name</label>
                          <input
                            type="text"
                            className="input-field"
                            value={formData.DB_NAME}
                            onChange={(e) => setFormData({ ...formData, DB_NAME: e.target.value })}
                          />
                        </div>
                      </div>
                    )}

                    <div>
                      <button
                        type="button"
                        onClick={testDatabase}
                        disabled={testLoading}
                        style={{
                          background: '#f8fafc',
                          border: '1px solid #cbd5e1',
                          borderRadius: 6,
                          padding: '6px 14px',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          color: '#0f172a',
                          cursor: 'pointer'
                        }}
                      >
                        {testLoading ? 'Testing...' : 'Test Database Connection'}
                      </button>
                    </div>
                  </div>
                )}

                {/* ─── TAB 3: META CLOUD API ─────────────────────────────── */}
                {activeTab === 'meta' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div>
                      <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                        Meta Graph API Base URL
                      </label>
                      <input
                        type="text"
                        className="input-field"
                        value={formData.WA_BUSINESS_URL}
                        onChange={(e) => setFormData({ ...formData, WA_BUSINESS_URL: e.target.value })}
                      />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                      <div>
                        <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                          API Version
                        </label>
                        <input
                          type="text"
                          className="input-field"
                          value={formData.WA_BUSINESS_VERSION}
                          onChange={(e) => setFormData({ ...formData, WA_BUSINESS_VERSION: e.target.value })}
                        />
                        <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: 2 }}>
                          e.g. v20.0, v21.0
                        </div>
                      </div>

                      <div>
                        <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                          Webhook Verification Token
                        </label>
                        <input
                          type="text"
                          className="input-field"
                          value={formData.WEBHOOK_VERIFY_TOKEN}
                          onChange={(e) => setFormData({ ...formData, WEBHOOK_VERIFY_TOKEN: e.target.value })}
                        />
                      </div>
                    </div>

                    <div style={{ marginTop: 8, padding: 12, background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0' }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a', marginBottom: 2 }}>
                        Meta 1-Click Embedded Signup (Facebook Login for Business)
                      </div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b', marginBottom: 12 }}>
                        Enables your clients to connect WhatsApp in under 2 minutes without visiting developers.facebook.com.
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 10 }}>
                        <div>
                          <label style={{ fontSize: '0.74rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 3 }}>
                            Meta App ID
                          </label>
                          <input
                            type="text"
                            className="input-field"
                            placeholder="e.g. 123456789012345"
                            value={formData.META_APP_ID || ''}
                            onChange={(e) => setFormData({ ...formData, META_APP_ID: e.target.value })}
                          />
                        </div>

                        <div>
                          <label style={{ fontSize: '0.74rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 3 }}>
                            Embedded Config ID
                          </label>
                          <input
                            type="text"
                            className="input-field"
                            placeholder="From WhatsApp > Embedded Signup"
                            value={formData.META_CONFIG_ID || ''}
                            onChange={(e) => setFormData({ ...formData, META_CONFIG_ID: e.target.value })}
                          />
                        </div>
                      </div>

                      <div>
                        <label style={{ fontSize: '0.74rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 3 }}>
                          Meta App Secret (Used securely server-side for OAuth token exchange)
                        </label>
                        <input
                          type="password"
                          className="input-field"
                          placeholder="App Secret from App Dashboard > Basic Settings"
                          value={formData.META_APP_SECRET || ''}
                          onChange={(e) => setFormData({ ...formData, META_APP_SECRET: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* ─── TAB 4: ERP & DEFAULTS ─────────────────────────────── */}
                {activeTab === 'erp' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                      <div>
                        <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                          Default Country Code
                        </label>
                        <input
                          type="text"
                          className="input-field"
                          value={formData.DEFAULT_COUNTRY_CODE}
                          onChange={(e) => setFormData({ ...formData, DEFAULT_COUNTRY_CODE: e.target.value })}
                        />
                        <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: 2 }}>
                          e.g. 91 (India), 971 (UAE), 1 (US)
                        </div>
                      </div>

                      <div>
                        <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                          Max Upload File Size (MB)
                        </label>
                        <input
                          type="number"
                          className="input-field"
                          value={formData.MAX_FILE_SIZE_MB}
                          onChange={(e) => setFormData({ ...formData, MAX_FILE_SIZE_MB: Number(e.target.value) })}
                        />
                        <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: 2 }}>
                          PDF Bill and media maximum size limit
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={formData.AUTO_PREFIX_COUNTRY_CODE}
                          onChange={(e) => setFormData({ ...formData, AUTO_PREFIX_COUNTRY_CODE: e.target.checked })}
                        />
                        <span style={{ fontSize: '0.82rem', color: '#334155' }}>
                          Auto-prefix country code to 10-digit mobile numbers
                        </span>
                      </label>

                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={formData.ALLOW_ERP_WITHOUT_AUTH}
                          onChange={(e) => setFormData({ ...formData, ALLOW_ERP_WITHOUT_AUTH: e.target.checked })}
                        />
                        <span style={{ fontSize: '0.82rem', color: '#334155' }}>
                          Allow ERP messages without username/password validation
                        </span>
                      </label>
                    </div>
                  </div>
                )}

                {/* Feedback message */}
                {testResult && (
                  <div style={{
                    marginTop: 16,
                    padding: '8px 12px',
                    borderRadius: 6,
                    fontSize: '0.78rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    background: testResult.type === 'success' ? '#f0fdf4' : '#fef2f2',
                    border: testResult.type === 'success' ? '1px solid #bbf7d0' : '1px solid #fecaca',
                    color: testResult.type === 'success' ? '#166534' : '#991b1b'
                  }}>
                    {testResult.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                    <span>{testResult.msg}</span>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Modal Footer */}
          <div style={{
            padding: '12px 20px',
            borderTop: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}>
            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
              Target: <code style={{ color: '#0f172a' }}>app-config.json</code>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '7px 14px',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  color: '#475569'
                }}
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={saving}
                className="btn btn-primary"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '7px 16px',
                  fontSize: '0.8rem'
                }}
              >
                {saving ? (
                  <Loader2 size={14} className="wa-spin" />
                ) : (
                  <Save size={14} />
                )}
                <span>Save & Apply</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

