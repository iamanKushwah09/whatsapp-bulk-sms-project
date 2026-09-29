import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import {
  Users, UserPlus, FolderPlus, Upload, Trash2, Search, X, Check,
  Download, Edit3, Loader2, CheckCircle2, AlertCircle, FileText,
  Tag, Phone, Mail, Sparkles, Filter, ChevronRight
} from 'lucide-react';

const VENDOR_URL = (import.meta.env.VITE_VENDOR_URL || import.meta.env.VITE_API_URL || 'http://localhost:5001').replace(/\/+$/, '');

interface ContactGroup {
  id: number;
  name: string;
  description?: string;
  color?: string;
  contact_count?: number;
}

interface Contact {
  id: number;
  name: string;
  phone_number: string;
  email?: string;
  group_id?: number;
  group_name?: string;
  group_color?: string;
  custom_fields?: any;
}

interface ContactManagerModalProps {
  token: string;
  isOpen: boolean;
  onClose: () => void;
  onSelectGroupForCampaign?: (group: ContactGroup) => void;
}

export const ContactManagerModal: React.FC<ContactManagerModalProps> = ({
  token,
  isOpen,
  onClose,
  onSelectGroupForCampaign
}) => {
  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [totalContacts, setTotalContacts] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Selected checkbox rows for bulk delete
  const [selectedContactIds, setSelectedContactIds] = useState<number[]>([]);

  // Sub-modal states
  const [isAddContactModal, setIsAddContactModal] = useState(false);
  const [isAddGroupModal, setIsAddGroupModal] = useState(false);
  const [isImportModal, setIsImportModal] = useState(false);

  // Add/Edit contact form states
  const [editingContactId, setEditingContactId] = useState<number | null>(null);
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactGroupId, setContactGroupId] = useState<number | ''>('');

  // Add group form states
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [newGroupColor, setNewGroupColor] = useState('#059669');

  // CSV Import form states
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<Array<{ name: string; phone: string; email?: string }>>([]);
  const [importGroupId, setImportGroupId] = useState<number | ''>('');
  const [importNewGroupName, setImportNewGroupName] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen && token) {
      fetchGroups();
      fetchContacts();
    }
  }, [isOpen, token, selectedGroupId, searchQuery]);

  // ─── Data Fetching ────────────────────────────────────────────────────────
  const fetchGroups = async () => {
    try {
      const res = await axios.get(`${VENDOR_URL}/user/contacts/groups`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setGroups(res.data.groups || []);
    } catch (err: any) {
      console.warn('Failed to fetch groups:', err.message);
    }
  };

  const fetchContacts = async () => {
    setIsLoading(true);
    try {
      const params: any = { limit: 500 };
      if (selectedGroupId) params.group_id = selectedGroupId;
      if (searchQuery.trim()) params.search = searchQuery.trim();

      const res = await axios.get(`${VENDOR_URL}/user/contacts`, {
        headers: { Authorization: `Bearer ${token}` },
        params
      });
      setContacts(res.data.contacts || []);
      setTotalContacts(res.data.total || 0);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to fetch contacts');
    } finally {
      setIsLoading(false);
    }
  };

  // ─── Group Handlers ───────────────────────────────────────────────────────
  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;

    try {
      await axios.post(
        `${VENDOR_URL}/user/contacts/groups`,
        { name: newGroupName.trim(), description: newGroupDesc.trim(), color: newGroupColor },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setSuccessMsg(`Group "${newGroupName}" created successfully!`);
      setNewGroupName('');
      setNewGroupDesc('');
      setIsAddGroupModal(false);
      fetchGroups();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to create group');
    }
  };

  const handleDeleteGroup = async (groupId: number, groupName: string) => {
    if (!window.confirm(`Delete group "${groupName}"? Contacts in this group will be kept as unassigned.`)) return;

    try {
      await axios.delete(`${VENDOR_URL}/user/contacts/groups/${groupId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (selectedGroupId === groupId) setSelectedGroupId(null);
      fetchGroups();
      fetchContacts();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to delete group');
    }
  };

  // ─── Single Contact Handlers ──────────────────────────────────────────────
  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactPhone.trim()) return;

    try {
      await axios.post(
        `${VENDOR_URL}/user/contacts`,
        {
          id: editingContactId || undefined,
          name: contactName.trim() || contactPhone.trim(),
          phone_number: contactPhone.trim(),
          email: contactEmail.trim() || null,
          group_id: contactGroupId !== '' ? Number(contactGroupId) : null
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      setSuccessMsg(editingContactId ? 'Contact updated!' : 'Contact added successfully!');
      setIsAddContactModal(false);
      setEditingContactId(null);
      setContactName('');
      setContactPhone('');
      setContactEmail('');
      setContactGroupId('');
      fetchContacts();
      fetchGroups();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to save contact');
    }
  };

  const handleDeleteSelectedContacts = async () => {
    if (selectedContactIds.length === 0) return;
    if (!window.confirm(`Delete ${selectedContactIds.length} selected contact(s)?`)) return;

    try {
      await axios.post(
        `${VENDOR_URL}/user/contacts/bulk-delete`,
        { ids: selectedContactIds },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setSelectedContactIds([]);
      setSuccessMsg('Selected contacts deleted');
      fetchContacts();
      fetchGroups();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to delete contacts');
    }
  };

  // ─── CSV Import Handlers ──────────────────────────────────────────────────
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportFile(file);
    const reader = new FileReader();

    reader.onload = (evt) => {
      const text = evt.target?.result as string;
      if (!text) return;

      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const parsed: Array<{ name: string; phone: string; email?: string }> = [];

      // Check if line 0 looks like header
      const firstLine = lines[0].toLowerCase();
      const hasHeader = firstLine.includes('phone') || firstLine.includes('mobile') || firstLine.includes('name') || firstLine.includes('number');
      const startIdx = hasHeader ? 1 : 0;

      for (let i = startIdx; i < lines.length; i++) {
        const line = lines[i];
        // Split by comma, tab, or semicolon
        const parts = line.split(/[,;\t]/).map(p => p.trim().replace(/^["']|["']$/g, ''));
        if (parts.length === 0) continue;

        let phone = '';
        let name = '';
        let email = '';

        if (parts.length === 1) {
          phone = parts[0];
          name = parts[0];
        } else if (parts.length === 2) {
          // Detect which column is phone
          if (/\d{7,}/.test(parts[0])) {
            phone = parts[0];
            name = parts[1];
          } else {
            name = parts[0];
            phone = parts[1];
          }
        } else {
          name = parts[0];
          phone = parts[1];
          email = parts[2];
        }

        // Clean digits
        const cleanDigits = phone.replace(/[^\d+]/g, '');
        if (cleanDigits.length >= 7) {
          parsed.push({ name: name || cleanDigits, phone: cleanDigits, email: email || undefined });
        }
      }

      setImportPreview(parsed.slice(0, 100)); // preview up to 100 rows
    };

    reader.readAsText(file);
  };

  const handleExecuteImport = async () => {
    if (!importFile) {
      setError('Please choose a CSV or TXT file to import');
      return;
    }

    setIsImporting(true);
    setError('');

    const reader = new FileReader();
    reader.onload = async (evt) => {
      const text = evt.target?.result as string;
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const items: Array<{ name: string; phone: string; email?: string }> = [];

      const firstLine = lines[0]?.toLowerCase() || '';
      const hasHeader = firstLine.includes('phone') || firstLine.includes('mobile') || firstLine.includes('name');
      const startIdx = hasHeader ? 1 : 0;

      for (let i = startIdx; i < lines.length; i++) {
        const parts = lines[i].split(/[,;\t]/).map(p => p.trim().replace(/^["']|["']$/g, ''));
        if (parts.length === 0) continue;

        let phone = '';
        let name = '';
        let email = '';

        if (parts.length === 1) {
          phone = parts[0];
          name = parts[0];
        } else if (parts.length === 2) {
          if (/\d{7,}/.test(parts[0])) {
            phone = parts[0];
            name = parts[1];
          } else {
            name = parts[0];
            phone = parts[1];
          }
        } else {
          name = parts[0];
          phone = parts[1];
          email = parts[2];
        }

        const cleanDigits = phone.replace(/[^\d+]/g, '');
        if (cleanDigits.length >= 7) {
          items.push({ name: name || cleanDigits, phone: cleanDigits, email: email || undefined });
        }
      }

      try {
        const res = await axios.post(
          `${VENDOR_URL}/user/contacts/import`,
          {
            contacts: items,
            group_id: importGroupId !== '' ? Number(importGroupId) : undefined,
            group_name: importNewGroupName.trim() || undefined
          },
          { headers: { Authorization: `Bearer ${token}` } }
        );

        setSuccessMsg(res.data.message || `Successfully imported ${items.length} contacts!`);
        setIsImportModal(false);
        setImportFile(null);
        setImportPreview([]);
        setImportGroupId('');
        setImportNewGroupName('');
        fetchContacts();
        fetchGroups();
      } catch (err: any) {
        setError(err.response?.data?.error || 'Failed to import contacts');
      } finally {
        setIsImporting(false);
      }
    };

    reader.readAsText(importFile);
  };

  const handleExportCSV = () => {
    if (contacts.length === 0) return;
    const header = 'Name,Phone Number,Email,Group\n';
    const rows = contacts.map(c => `"${c.name}","${c.phone_number}","${c.email || ''}","${c.group_name || ''}"`).join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `contacts_export_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (!isOpen) return null;

  const totalAllCount = groups.reduce((acc, g) => acc + (g.contact_count || 0), 0);

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      width: '100%',
      height: '100%',
      background: 'rgba(15, 23, 42, 0.75)',
      backdropFilter: 'blur(6px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 9999,
      padding: 16
    }}>
      <div style={{
        maxWidth: 1100,
        width: '100%',
        maxHeight: '90vh',
        background: '#ffffff',
        borderRadius: 24,
        boxShadow: '0 25px 60px -15px rgba(0,0,0,0.3)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        animation: 'fadeIn 0.2s ease-out'
      }}>

        {/* ─── MODAL HEADER ─── */}
        <div style={{
          padding: '1.25rem 1.75rem',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          background: 'linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              background: 'rgba(5, 150, 105, 0.12)',
              color: 'var(--accent-green)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}>
              <Users size={22} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                Contact Book & Group Lists
              </h3>
              <p style={{ fontSize: '0.78rem', color: '#64748b', margin: 0 }}>
                Organize reusable contacts, import CSVs, and launch targeted bulk campaigns
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              className="btn btn-secondary"
              onClick={handleExportCSV}
              style={{ fontSize: '0.82rem', padding: '8px 12px' }}
              title="Export all contacts to CSV"
            >
              <Download size={14} /> Export CSV
            </button>

            <button
              className="btn btn-secondary"
              onClick={() => {
                setIsImportModal(true);
                setImportFile(null);
                setImportPreview([]);
              }}
              style={{ fontSize: '0.82rem', padding: '8px 14px', background: 'rgba(37, 99, 235, 0.08)', color: 'var(--accent-blue)', border: '1px solid rgba(37, 99, 235, 0.2)' }}
            >
              <Upload size={14} /> Import CSV / TXT
            </button>

            <button
              className="btn"
              onClick={() => {
                setEditingContactId(null);
                setContactName('');
                setContactPhone('');
                setContactEmail('');
                setContactGroupId(selectedGroupId !== null ? selectedGroupId : '');
                setIsAddContactModal(true);
              }}
              style={{ fontSize: '0.82rem', padding: '8px 16px', background: 'var(--accent-green)' }}
            >
              <UserPlus size={14} /> Add Contact
            </button>

            <button
              onClick={onClose}
              style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 6, borderRadius: 8 }}
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* ─── ALERTS ─── */}
        {error && (
          <div style={{ margin: '12px 1.75rem 0', background: 'rgba(239,68,68,0.1)', border: '1px solid var(--accent-red)', padding: '10px 14px', borderRadius: 10, color: 'var(--accent-red)', fontSize: '0.82rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><AlertCircle size={16} /> {error}</div>
            <button onClick={() => setError('')} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}><X size={14} /></button>
          </div>
        )}

        {successMsg && (
          <div style={{ margin: '12px 1.75rem 0', background: 'rgba(5,150,105,0.1)', border: '1px solid var(--accent-green)', padding: '10px 14px', borderRadius: 10, color: 'var(--accent-green)', fontSize: '0.82rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><CheckCircle2 size={16} /> {successMsg}</div>
            <button onClick={() => setSuccessMsg('')} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}><X size={14} /></button>
          </div>
        )}

        {/* ─── MODAL MAIN CONTENT (SPLIT LAYOUT: GROUPS SIDEBAR + CONTACTS TABLE) ─── */}
        <div className="contact-book-split" style={{ display: 'grid', gridTemplateColumns: '260px 1fr', flex: 1, minHeight: 450, overflow: 'hidden' }}>

          {/* ─── LEFT: GROUPS SIDEBAR ─── */}
          <div style={{
            borderRight: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            flexDirection: 'column',
            padding: '1.25rem 1rem',
            overflowY: 'auto'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                Contact Lists
              </span>
              <button
                type="button"
                onClick={() => {
                  setNewGroupName('');
                  setNewGroupDesc('');
                  setNewGroupColor('#059669');
                  setIsAddGroupModal(true);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--accent-green)',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4
                }}
              >
                <FolderPlus size={14} /> + New Group
              </button>
            </div>

            {/* "All Contacts" Item */}
            <div
              onClick={() => setSelectedGroupId(null)}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '9px 12px',
                borderRadius: 10,
                cursor: 'pointer',
                background: selectedGroupId === null ? '#ffffff' : 'transparent',
                border: selectedGroupId === null ? '1px solid #cbd5e1' : '1px solid transparent',
                boxShadow: selectedGroupId === null ? '0 2px 4px rgba(0,0,0,0.04)' : 'none',
                fontWeight: selectedGroupId === null ? 700 : 500,
                color: selectedGroupId === null ? '#0f172a' : '#475569',
                marginBottom: 6,
                transition: 'all 0.15s ease'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Users size={16} color="var(--accent-green)" />
                <span style={{ fontSize: '0.85rem' }}>All Contacts</span>
              </div>
              <span style={{ fontSize: '0.75rem', background: '#e2e8f0', padding: '2px 7px', borderRadius: 12, fontWeight: 700 }}>
                {totalAllCount || contacts.length}
              </span>
            </div>

            {/* Custom Groups List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
              {groups.map(g => (
                <div
                  key={g.id}
                  onClick={() => setSelectedGroupId(g.id)}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 10px',
                    borderRadius: 10,
                    cursor: 'pointer',
                    background: selectedGroupId === g.id ? '#ffffff' : 'transparent',
                    border: selectedGroupId === g.id ? '1px solid #cbd5e1' : '1px solid transparent',
                    boxShadow: selectedGroupId === g.id ? '0 2px 4px rgba(0,0,0,0.04)' : 'none',
                    fontWeight: selectedGroupId === g.id ? 700 : 500,
                    color: selectedGroupId === g.id ? '#0f172a' : '#475569',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden' }}>
                    <div style={{ width: 10, height: 10, borderRadius: '50%', background: g.color || 'var(--accent-green)', flexShrink: 0 }} />
                    <span style={{ fontSize: '0.82rem', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                      {g.name}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: '0.72rem', background: '#e2e8f0', padding: '2px 6px', borderRadius: 10, fontWeight: 700 }}>
                      {g.contact_count || 0}
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteGroup(g.id, g.name);
                      }}
                      style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 2 }}
                      title="Delete group"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Quick Action: Select Group for Bulk Campaign */}
            {selectedGroupId && onSelectGroupForCampaign && (
              <div style={{ marginTop: 'auto', paddingTop: 16 }}>
                <button
                  className="btn"
                  onClick={() => {
                    const grp = groups.find(g => g.id === selectedGroupId);
                    if (grp) {
                      onSelectGroupForCampaign(grp);
                      onClose();
                    }
                  }}
                  style={{ width: '100%', justifyContent: 'center', background: 'var(--accent-blue)', fontSize: '0.8rem', padding: '10px 12px' }}
                >
                  <Sparkles size={14} /> Send Campaign to This Group
                </button>
              </div>
            )}
          </div>

          {/* ─── RIGHT: CONTACTS TABLE & SEARCH ─── */}
          <div style={{ display: 'flex', flexDirection: 'column', padding: '1.25rem 1.5rem', overflowY: 'auto' }}>

            {/* Search Bar & Bulk Actions */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, gap: 12 }}>
              <div style={{ position: 'relative', flex: 1, maxWidth: 360 }}>
                <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                <input
                  className="form-control"
                  style={{ paddingLeft: 36, fontSize: '0.85rem' }}
                  placeholder="Search by name or phone number..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                />
              </div>

              {selectedContactIds.length > 0 && (
                <button
                  className="btn btn-danger"
                  onClick={handleDeleteSelectedContacts}
                  style={{ fontSize: '0.8rem', padding: '7px 14px' }}
                >
                  <Trash2 size={13} /> Delete Selected ({selectedContactIds.length})
                </button>
              )}
            </div>

            {/* Contacts Table */}
            <div style={{ flex: 1, overflowX: 'auto' }}>
              <table className="wa-table" style={{ width: '100%', fontSize: '0.85rem' }}>
                <thead>
                  <tr>
                    <th style={{ width: 36 }}>
                      <input
                        type="checkbox"
                        checked={contacts.length > 0 && selectedContactIds.length === contacts.length}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedContactIds(contacts.map(c => c.id));
                          else setSelectedContactIds([]);
                        }}
                      />
                    </th>
                    <th>Name</th>
                    <th>WhatsApp Phone</th>
                    <th>Email</th>
                    <th>Group List</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '3rem 0', color: '#94a3b8' }}>
                        <Loader2 size={24} className="wa-spin" style={{ margin: '0 auto 8px' }} />
                        <div>Loading contacts...</div>
                      </td>
                    </tr>
                  ) : contacts.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '3.5rem 0', color: '#94a3b8' }}>
                        <Users size={32} style={{ margin: '0 auto 10px', opacity: 0.5 }} />
                        <div style={{ fontWeight: 700, color: '#334155', marginBottom: 4 }}>No contacts found</div>
                        <div style={{ fontSize: '0.8rem' }}>
                          Import a CSV file or click "+ Add Contact" to build your recipient list.
                        </div>
                      </td>
                    </tr>
                  ) : (
                    contacts.map(c => (
                      <tr key={c.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={selectedContactIds.includes(c.id)}
                            onChange={(e) => {
                              if (e.target.checked) setSelectedContactIds([...selectedContactIds, c.id]);
                              else setSelectedContactIds(selectedContactIds.filter(id => id !== c.id));
                            }}
                          />
                        </td>
                        <td style={{ fontWeight: 700, color: '#0f172a' }}>{c.name}</td>
                        <td style={{ fontFamily: 'monospace', color: 'var(--accent-blue)', fontWeight: 700 }}>
                          +{c.phone_number}
                        </td>
                        <td style={{ color: '#64748b' }}>{c.email || '—'}</td>
                        <td>
                          {c.group_name ? (
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              padding: '2px 8px',
                              borderRadius: 12,
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              background: 'rgba(5, 150, 105, 0.1)',
                              color: c.group_color || 'var(--accent-green)'
                            }}>
                              <span style={{ width: 6, height: 6, borderRadius: '50%', background: c.group_color || 'var(--accent-green)' }} />
                              {c.group_name}
                            </span>
                          ) : (
                            <span style={{ color: '#94a3b8', fontSize: '0.74rem' }}>Unassigned</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            onClick={() => {
                              setEditingContactId(c.id);
                              setContactName(c.name);
                              setContactPhone(c.phone_number);
                              setContactEmail(c.email || '');
                              setContactGroupId(c.group_id || '');
                              setIsAddContactModal(true);
                            }}
                            style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: 4, marginRight: 6 }}
                            title="Edit Contact"
                          >
                            <Edit3 size={14} />
                          </button>
                          <button
                            onClick={async () => {
                              if (!window.confirm(`Delete contact "${c.name}"?`)) return;
                              try {
                                await axios.delete(`${VENDOR_URL}/user/contacts/${c.id}`, { headers: { Authorization: `Bearer ${token}` } });
                                fetchContacts();
                                fetchGroups();
                              } catch (e) {}
                            }}
                            style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: 4 }}
                            title="Delete Contact"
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

            <div style={{ marginTop: 12, fontSize: '0.78rem', color: '#94a3b8', display: 'flex', justifyContent: 'space-between' }}>
              <span>Showing {contacts.length} of {totalContacts} contact(s)</span>
              <span>Supported variables: <code>{'{{name}}'}</code>, <code>{'{{phone}}'}</code></span>
            </div>
          </div>

        </div>

      </div>

      {/* ─── SUB-MODAL 1: ADD / EDIT CONTACT ─── */}
      {isAddContactModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100000, padding: 20 }}>
          <div className="card" style={{ maxWidth: 440, width: '100%', margin: 0 }}>
            <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <UserPlus style={{ color: 'var(--accent-green)' }} size={20} />
                <span>{editingContactId ? 'Edit Contact' : 'Add New Contact'}</span>
              </div>
              <button onClick={() => setIsAddContactModal(false)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}><X size={18} /></button>
            </div>

            <form onSubmit={handleSaveContact} style={{ marginTop: 16 }}>
              <div className="form-group">
                <label>WhatsApp Phone Number *</label>
                <input
                  className="form-control"
                  placeholder="e.g. 919876543210"
                  value={contactPhone}
                  onChange={e => setContactPhone(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label>Contact Full Name</label>
                <input
                  className="form-control"
                  placeholder="e.g. John Doe"
                  value={contactName}
                  onChange={e => setContactName(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Email Address (Optional)</label>
                <input
                  className="form-control"
                  type="email"
                  placeholder="john@example.com"
                  value={contactEmail}
                  onChange={e => setContactEmail(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Assign to Group List</label>
                <select
                  className="form-control"
                  value={contactGroupId}
                  onChange={e => setContactGroupId(e.target.value ? Number(e.target.value) : '')}
                >
                  <option value="">-- No Group (Unassigned) --</option>
                  {groups.map(g => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setIsAddContactModal(false)}>Cancel</button>
                <button type="submit" className="btn" style={{ background: 'var(--accent-green)' }}>
                  {editingContactId ? 'Update Contact' : 'Save Contact'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── SUB-MODAL 2: CREATE CONTACT GROUP ─── */}
      {isAddGroupModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100000, padding: 20 }}>
          <div className="card" style={{ maxWidth: 420, width: '100%', margin: 0 }}>
            <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <FolderPlus style={{ color: 'var(--accent-green)' }} size={20} />
                <span>Create New Group List</span>
              </div>
              <button onClick={() => setIsAddGroupModal(false)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}><X size={18} /></button>
            </div>

            <form onSubmit={handleCreateGroup} style={{ marginTop: 16 }}>
              <div className="form-group">
                <label>Group Name *</label>
                <input
                  className="form-control"
                  placeholder="e.g. VIP Customers, July Leads, Delhi Retailers"
                  value={newGroupName}
                  onChange={e => setNewGroupName(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label>Description (Optional)</label>
                <input
                  className="form-control"
                  placeholder="Brief note about this list"
                  value={newGroupDesc}
                  onChange={e => setNewGroupDesc(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Badge Color</label>
                <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                  {['#059669', '#2563eb', '#7c3aed', '#ea580c', '#db2777', '#0891b2'].map(col => (
                    <div
                      key={col}
                      onClick={() => setNewGroupColor(col)}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: '50%',
                        background: col,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        border: newGroupColor === col ? '3px solid #0f172a' : 'none'
                      }}
                    >
                      {newGroupColor === col && <Check size={14} color="#fff" />}
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setIsAddGroupModal(false)}>Cancel</button>
                <button type="submit" className="btn" style={{ background: 'var(--accent-green)' }}>
                  Create Group List
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── SUB-MODAL 3: IMPORT CSV / TXT FILE ─── */}
      {isImportModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100000, padding: 20 }}>
          <div className="card" style={{ maxWidth: 560, width: '100%', margin: 0 }}>
            <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Upload style={{ color: 'var(--accent-blue)' }} size={20} />
                <span>Import Contacts via CSV / TXT</span>
              </div>
              <button onClick={() => setIsImportModal(false)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}><X size={18} /></button>
            </div>

            <div style={{ marginTop: 14 }}>
              <p style={{ fontSize: '0.85rem', color: '#64748b', marginBottom: 12 }}>
                Upload a <code>.csv</code> or <code>.txt</code> file. Columns supported: <code>Name, Phone, Email</code> or plain phone numbers.
              </p>

              {/* Drag & Drop File Zone */}
              <div
                onClick={() => fileInputRef.current?.click()}
                style={{
                  border: '2px dashed #cbd5e1',
                  borderRadius: 14,
                  padding: '2rem 1.5rem',
                  textAlign: 'center',
                  cursor: 'pointer',
                  background: importFile ? 'rgba(5,150,105,0.04)' : '#f8fafc',
                  marginBottom: 16
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.txt"
                  onChange={handleFileChange}
                  style={{ display: 'none' }}
                />
                <Upload size={32} style={{ color: importFile ? 'var(--accent-green)' : '#94a3b8', margin: '0 auto 8px' }} />
                <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.9rem' }}>
                  {importFile ? importFile.name : 'Click to select CSV / TXT file'}
                </div>
                <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: 4 }}>
                  {importFile ? `${(importFile.size / 1024).toFixed(1)} KB` : 'Supports comma, semicolon, tab, or newline delimited phone lists'}
                </div>
              </div>

              {/* Preview Box */}
              {importPreview.length > 0 && (
                <div style={{ marginBottom: 16, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: '10px 14px', maxHeight: 120, overflowY: 'auto' }}>
                  <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                    Detected {importPreview.length}+ Valid Numbers Preview:
                  </span>
                  <div style={{ fontSize: '0.78rem', color: '#334155', marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {importPreview.slice(0, 10).map((p, idx) => (
                      <span key={idx} style={{ background: '#ffffff', border: '1px solid #cbd5e1', padding: '2px 8px', borderRadius: 6 }}>
                        {p.name !== p.phone ? `${p.name} (${p.phone})` : p.phone}
                      </span>
                    ))}
                    {importPreview.length > 10 && <span style={{ color: '#64748b' }}>+{importPreview.length - 10} more</span>}
                  </div>
                </div>
              )}

              {/* Assign to Group */}
              <div className="form-group">
                <label>Assign to Existing Group</label>
                <select
                  className="form-control"
                  value={importGroupId}
                  onChange={e => {
                    setImportGroupId(e.target.value ? Number(e.target.value) : '');
                    if (e.target.value) setImportNewGroupName('');
                  }}
                >
                  <option value="">-- Choose Existing Group --</option>
                  {groups.map(g => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
              </div>

              <div style={{ textAlign: 'center', margin: '6px 0', fontSize: '0.78rem', color: '#94a3b8' }}>— OR Create New Group for this Import —</div>

              <div className="form-group">
                <label>New Group Name</label>
                <input
                  className="form-control"
                  placeholder="e.g. August Imported Leads"
                  value={importNewGroupName}
                  onChange={e => {
                    setImportNewGroupName(e.target.value);
                    if (e.target.value) setImportGroupId('');
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setIsImportModal(false)}>Cancel</button>
                <button
                  type="button"
                  className="btn"
                  onClick={handleExecuteImport}
                  disabled={!importFile || isImporting}
                  style={{ background: 'var(--accent-blue)' }}
                >
                  {isImporting ? <><Loader2 size={15} className="wa-spin" /> Importing...</> : `Import ${importPreview.length > 0 ? `${importPreview.length} Contacts` : 'Contacts'}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
