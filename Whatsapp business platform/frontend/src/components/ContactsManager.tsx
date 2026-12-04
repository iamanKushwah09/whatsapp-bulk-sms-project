import React, { useState, useEffect } from 'react';
import { Users, FolderPlus, UserPlus, Upload, Trash2, Loader2, CheckCircle2 } from 'lucide-react';
import api from '../services/api';

export const ContactsManager: React.FC = () => {
  const [groups, setGroups] = useState<any[]>([]);
  const [contacts, setContacts] = useState<any[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [loading, setLoading] = useState(false);

  // Modals / forms
  const [newGroupName, setNewGroupName] = useState('');
  const [singleName, setSingleName] = useState('');
  const [singlePhone, setSinglePhone] = useState('');
  const [csvText, setCsvText] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [gRes, cRes] = await Promise.all([
        api.get('/contacts/groups'),
        api.get(selectedGroupId ? `/contacts?group_id=${selectedGroupId}` : '/contacts')
      ]);
      setGroups(gRes.data?.groups || []);
      setContacts(cRes.data?.contacts || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedGroupId]);

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    try {
      await api.post('/contacts/groups', { name: newGroupName.trim() });
      setNewGroupName('');
      setMsg('Group created successfully!');
      loadData();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to create group');
    }
  };

  const handleDeleteGroup = async (id: number) => {
    if (!window.confirm('Delete this contact group and all its contacts?')) return;
    try {
      await api.delete(`/contacts/groups/${id}`);
      loadData();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete group');
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!singlePhone.trim()) return;
    try {
      await api.post('/contacts', {
        name: singleName.trim(),
        phone_number: singlePhone.trim(),
        group_id: selectedGroupId || undefined
      });
      setSingleName('');
      setSinglePhone('');
      setMsg('Contact added successfully!');
      loadData();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to add contact');
    }
  };

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvText.trim()) return;

    // Parse CSV lines (format: Phone, Name or just Phone)
    const lines = csvText.split('\n').map(l => l.trim()).filter(Boolean);
    const parsed = lines.map(line => {
      const parts = line.split(/[,\t]+/);
      return {
        phone_number: parts[0]?.trim(),
        name: parts[1]?.trim() || ''
      };
    });

    try {
      const res = await api.post('/contacts/import', {
        contacts: parsed,
        group_id: selectedGroupId || undefined
      });
      setCsvText('');
      setMsg(res.data?.message || 'Contacts imported!');
      loadData();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to import contacts');
    }
  };

  const handleDeleteContact = async (id: number) => {
    try {
      await api.delete(`/contacts/${id}`);
      loadData();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete contact');
    }
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 20 }}>
      {/* Groups Column */}
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
          <Users size={18} style={{ color: 'var(--accent-green)' }} />
          <h3 style={{ fontSize: '0.95rem', fontWeight: 800 }}>Contact Groups</h3>
        </div>

        {/* Create Group Form */}
        <form onSubmit={handleCreateGroup} style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          <input
            type="text"
            className="form-control"
            placeholder="New Group Name..."
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" style={{ flexShrink: 0, padding: '8px 12px' }}>
            <FolderPlus size={15} />
            <span>Add</span>
          </button>
        </form>

        {/* Group Selector Pills */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button
            type="button"
            onClick={() => setSelectedGroupId('')}
            style={{
              padding: '8px 12px',
              borderRadius: 8,
              border: '1px solid',
              borderColor: selectedGroupId === '' ? 'var(--accent-green)' : 'var(--border-color)',
              background: selectedGroupId === '' ? 'var(--accent-green-light)' : '#ffffff',
              color: selectedGroupId === '' ? 'var(--accent-green)' : 'var(--text-primary)',
              textAlign: 'left',
              fontWeight: 700,
              fontSize: '0.8rem',
              cursor: 'pointer'
            }}
          >
            All Contacts
          </button>

          {groups.map(g => (
            <div
              key={g.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '6px 12px',
                borderRadius: 8,
                border: '1px solid',
                borderColor: selectedGroupId === String(g.id) ? 'var(--accent-green)' : 'var(--border-color)',
                background: selectedGroupId === String(g.id) ? 'var(--accent-green-light)' : '#ffffff',
                cursor: 'pointer'
              }}
              onClick={() => setSelectedGroupId(String(g.id))}
            >
              <div style={{ fontWeight: 700, fontSize: '0.8rem', color: selectedGroupId === String(g.id) ? 'var(--accent-green)' : 'var(--text-primary)' }}>
                {g.name} <span style={{ color: 'var(--text-muted)', fontWeight: 'normal' }}>({g.contact_count || 0})</span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteGroup(g.id);
                }}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 4 }}
                title="Delete group"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Contacts List & Quick Add */}
      <div className="card" style={{ gridColumn: 'span 2' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <h3 style={{ fontSize: '0.95rem', fontWeight: 800 }}>Contacts Directory</h3>
            <p style={{ fontSize: '0.74rem', color: '#64748b' }}>
              {selectedGroupId ? `Filtered by selected group` : 'Showing all contacts'} ({contacts.length} total)
            </p>
          </div>
          {msg && (
            <div style={{ fontSize: '0.76rem', color: 'var(--accent-green)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
              <CheckCircle2 size={14} />
              <span>{msg}</span>
            </div>
          )}
        </div>

        {/* Quick Add Form */}
        <div style={{ background: '#f8fafc', padding: 12, borderRadius: 10, border: '1px solid #e2e8f0', marginBottom: 16 }}>
          <form onSubmit={handleAddContact} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
            <input
              type="text"
              className="form-control"
              placeholder="Name (e.g. Rahul Sharma)"
              value={singleName}
              onChange={(e) => setSingleName(e.target.value)}
              style={{ fontSize: '0.8rem', padding: '6px 10px' }}
            />
            <input
              type="text"
              className="form-control"
              placeholder="Phone (e.g. 919876543210)"
              value={singlePhone}
              onChange={(e) => setSinglePhone(e.target.value)}
              required
              style={{ fontSize: '0.8rem', padding: '6px 10px' }}
            />
            <button type="submit" className="btn btn-primary" style={{ fontSize: '0.78rem', padding: '6px 12px' }}>
              <UserPlus size={14} />
              <span>Add</span>
            </button>
          </form>
        </div>

        {/* Bulk Import Collapsible */}
        <details style={{ marginBottom: 16, background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: 10 }}>
          <summary style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--accent-blue)', cursor: 'pointer' }}>
            + Bulk Paste or CSV Import Contacts
          </summary>
          <form onSubmit={handleImportCsv} style={{ marginTop: 10 }}>
            <textarea
              className="form-control"
              rows={4}
              placeholder="Paste contacts here, one per line (Format: 919876543210, Customer Name)..."
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              style={{ fontSize: '0.78rem', fontFamily: 'var(--font-mono)', marginBottom: 8 }}
            />
            <button type="submit" className="btn btn-secondary" style={{ fontSize: '0.76rem', padding: '6px 12px' }}>
              <Upload size={13} />
              <span>Import to Active Group</span>
            </button>
          </form>
        </details>

        {/* Contacts Table */}
        <div className="table-responsive">
          <table className="custom-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Phone Number</th>
                <th>Added Date</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {contacts.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', color: '#94a3b8', padding: 24 }}>
                    No contacts found. Add contacts above or import from CSV.
                  </td>
                </tr>
              ) : (
                contacts.map(c => (
                  <tr key={c.id}>
                    <td style={{ fontWeight: 600 }}>{c.name || 'Customer'}</td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{c.phone_number}</td>
                    <td style={{ fontSize: '0.74rem', color: '#64748b' }}>
                      {new Date(c.created_at).toLocaleDateString()}
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() => handleDeleteContact(c.id)}
                        style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}
                        title="Delete contact"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

