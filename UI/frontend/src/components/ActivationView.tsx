import React, { useState } from 'react';
import axios from 'axios';
import { KeyRound, CheckCircle2 } from 'lucide-react';

const VENDOR_URL = (import.meta.env.VITE_VENDOR_URL || import.meta.env.VITE_API_URL || 'http://localhost:5001').replace(/\/+$/, '');

interface ActivationViewProps {
  onActivated: () => void;
}

export const ActivationView: React.FC<ActivationViewProps> = ({ onActivated }) => {
  const [licenseId, setLicenseId] = useState('');
  const [licenseKey, setLicenseKey] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setError('');
      setSuccessMsg('');
      const res = await axios.post(`${VENDOR_URL}/admin/activate`, {
        license_id: licenseId.trim(),
        license_key: licenseKey.trim(),
        admin_password: adminPassword
      });

      setSuccessMsg(`Vendor backend activated! Log in using ${res.data.activation.admin_email}`);
      setTimeout(() => {
        onActivated();
      }, 1500);
    } catch (err: any) {
      setError(err.response?.data?.error || 'First-run activation failed. Check license credentials.');
    }
  };

  return (
    <div className="card" style={{ maxWidth: 500, margin: '4rem auto' }}>
      <div className="card-title" style={{ justifyContent: 'center', gap: 10 }}>
        <KeyRound style={{ color: 'var(--accent-green)' }} /> Vendor First-Run Activation
      </div>
      <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: 20, textAlign: 'center' }}>
        Paste the license details issued by Super Admin to initialize this vendor backend instance.
      </p>

      {error && <div style={{ color: 'var(--accent-red)', marginBottom: 12 }}>{error}</div>}
      {successMsg && <div style={{ color: 'var(--accent-green)', marginBottom: 12 }}>{successMsg}</div>}

      <form onSubmit={handleActivate}>
        <div className="form-group">
          <label>License ID (UUID)</label>
          <input
            className="form-control"
            placeholder="e.g. 123e4567-e89b-12d3-a456-426614174000"
            value={licenseId}
            onChange={e => setLicenseId(e.target.value)}
            required
          />
        </div>
        <div className="form-group">
          <label>Signed License Token (RS256 JWT)</label>
          <textarea
            className="form-control"
            rows={4}
            placeholder="Paste raw signed license token string..."
            value={licenseKey}
            onChange={e => setLicenseKey(e.target.value)}
            required
          />
        </div>
        <div className="form-group">
          <label>Reseller Admin Password</label>
          <input
            className="form-control"
            type="password"
            value={adminPassword}
            onChange={e => setAdminPassword(e.target.value)}
            required
          />
        </div>
        <button className="btn" style={{ width: '100%' }} type="submit">Activate Vendor Instance</button>
      </form>
    </div>
  );
};
