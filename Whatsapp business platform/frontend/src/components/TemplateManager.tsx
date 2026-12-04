import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  PlusCircle,
  Trash2,
  RefreshCw,
  Search,
  CheckCircle2,
  Clock,
  AlertCircle,
  XCircle,
  FileText,
  Image as ImageIcon,
  FileCheck,
  ExternalLink,
  Phone,
  MessageSquare,
  HelpCircle,
  X,
  Loader2,
  Send,
  UploadCloud,
  File,
  ShieldCheck,
  Zap,
  ShoppingBag,
  Truck,
  Receipt,
  Gift,
  Calendar,
  Lock,
  ChevronRight,
  Info
} from 'lucide-react';
import api from '../services/api';

interface TemplateManagerProps {
  onTemplateCreated?: () => void;
}

interface TemplatePreset {
  id: string;
  title: string;
  tag: string;
  icon: any;
  description: string;
  category: 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';
  language: string;
  headerType: 'NONE' | 'TEXT' | 'IMAGE' | 'DOCUMENT';
  headerText?: string;
  bodyText: string;
  bodyExamples: { [key: string]: string };
  footerText?: string;
  buttons: Array<{ type: 'QUICK_REPLY' | 'URL' | 'PHONE_NUMBER'; text: string; url?: string; phone_number?: string }>;
}

const TEMPLATE_PRESETS: TemplatePreset[] = [
  {
    id: 'order_invoice_pdf',
    title: 'Order Confirmation & Invoice PDF',
    tag: 'E-Commerce / Retail',
    icon: ShoppingBag,
    description: 'Sends formal order confirmation with an attached PDF invoice document.',
    category: 'UTILITY',
    language: 'en_US',
    headerType: 'DOCUMENT',
    bodyText: 'Hello {{1}}, thank you for your order {{2}}! Your payment has been confirmed and we have attached your official tax invoice PDF below.',
    bodyExamples: { '{{1}}': 'Rahul Sharma', '{{2}}': 'ORD-98214' },
    footerText: 'Thank you for choosing Logic First Technologies.',
    buttons: [
      { type: 'URL', text: 'Track Order', url: 'https://example.com/track/{{1}}' },
      { type: 'QUICK_REPLY', text: 'Need Help?' }
    ]
  },
  {
    id: 'shipping_tracker',
    title: 'Shipment & Out for Delivery',
    tag: 'Logistics',
    icon: Truck,
    description: 'Instant notification when an order is shipped or out for delivery with courier tracking.',
    category: 'UTILITY',
    language: 'en_US',
    headerType: 'TEXT',
    headerText: 'Shipment Update',
    bodyText: 'Hi {{1}}, great news! Your package for order {{2}} is out for delivery with {{3}}. The delivery executive will arrive today.',
    bodyExamples: { '{{1}}': 'Pooja Patel', '{{2}}': 'ORD-7721', '{{3}}': 'BlueDart Express' },
    footerText: 'Keep your OTP ready upon delivery.',
    buttons: [
      { type: 'URL', text: 'Live Tracking', url: 'https://track.example.com' },
      { type: 'PHONE_NUMBER', text: 'Call Support', phone_number: '+919876543210' }
    ]
  },
  {
    id: 'payment_receipt_pdf',
    title: 'Payment Receipt / Tax Invoice',
    tag: 'Billing & Finance',
    icon: Receipt,
    description: 'Acknowledges receipt of payment and sends official transaction receipt PDF.',
    category: 'UTILITY',
    language: 'en_US',
    headerType: 'DOCUMENT',
    bodyText: 'Dear {{1}}, we have successfully received your payment of {{2}} towards invoice {{3}}. Your receipt has been attached for your records.',
    bodyExamples: { '{{1}}': 'Amit Verma', '{{2}}': '₹3,499.00', '{{3}}': 'INV-2026-88' },
    footerText: 'Account & Billing Department',
    buttons: [
      { type: 'URL', text: 'View Billing Portal', url: 'https://billing.example.com' }
    ]
  },
  {
    id: 'festive_promo_banner',
    title: 'Festive Flash Sale & Promo Banner',
    tag: 'Marketing',
    icon: Gift,
    description: 'High-converting promotional broadcast with banner image, discount code, and shop link.',
    category: 'MARKETING',
    language: 'en_US',
    headerType: 'IMAGE',
    bodyText: 'Exciting News {{1}}! Our Mega Season Sale is now live with flat {{2}}% OFF on all catalog items. Use coupon code {{3}} at checkout.',
    bodyExamples: { '{{1}}': 'Valued Customer', '{{2}}': '40', '{{3}}': 'FESTIVE40' },
    footerText: 'Reply STOP to unsubscribe.',
    buttons: [
      { type: 'URL', text: 'Shop Now', url: 'https://store.example.com' }
    ]
  },
  {
    id: 'appointment_reminder',
    title: 'Appointment / Booking Reminder',
    tag: 'Healthcare / Services',
    icon: Calendar,
    description: 'Automated reminder before scheduled appointment with 1-click confirmation.',
    category: 'UTILITY',
    language: 'en_US',
    headerType: 'TEXT',
    headerText: 'Appointment Reminder',
    bodyText: 'Hello {{1}}, this is a friendly reminder for your upcoming {{2}} consultation scheduled on {{3}}. Please let us know if you need to reschedule.',
    bodyExamples: { '{{1}}': 'Dr. Sharma', '{{2}}': 'Health Checkup', '{{3}}': 'Tomorrow at 11:30 AM' },
    footerText: 'Please arrive 10 minutes prior.',
    buttons: [
      { type: 'QUICK_REPLY', text: 'Confirm Booking' },
      { type: 'QUICK_REPLY', text: 'Reschedule' }
    ]
  },
  {
    id: 'login_otp_security',
    title: 'Secure OTP / Verification Code',
    tag: 'Security & Auth',
    icon: Lock,
    description: 'Delivers time-sensitive one-time verification password with Copy Code button.',
    category: 'AUTHENTICATION',
    language: 'en_US',
    headerType: 'NONE',
    bodyText: 'Your verification code is {{1}}. This code is valid for 10 minutes. For your account security, never share this code with anyone.',
    bodyExamples: { '{{1}}': '582910' },
    footerText: 'Security Alert - Logic First',
    buttons: [
      { type: 'URL', text: 'Copy Code', url: 'https://example.com/otp' }
    ]
  }
];

export const TemplateManager: React.FC<TemplateManagerProps> = ({ onTemplateCreated }) => {
  const [templates, setTemplates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'APPROVED' | 'PENDING' | 'REJECTED'>('ALL');
  const [deletingName, setDeletingName] = useState<string | null>(null);

  // Modal / Creator State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showPresetPicker, setShowPresetPicker] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Form Fields
  const [name, setName] = useState('');
  const [category, setCategory] = useState<'MARKETING' | 'UTILITY' | 'AUTHENTICATION'>('UTILITY');
  const [language, setLanguage] = useState('en_US');
  const [headerType, setHeaderType] = useState<'NONE' | 'TEXT' | 'IMAGE' | 'DOCUMENT'>('DOCUMENT');
  const [headerText, setHeaderText] = useState('');
  const [bodyText, setBodyText] = useState(TEMPLATE_PRESETS[0].bodyText);
  const [bodyExamples, setBodyExamples] = useState<{ [key: string]: string }>(TEMPLATE_PRESETS[0].bodyExamples);
  const [footerText, setFooterText] = useState(TEMPLATE_PRESETS[0].footerText || '');
  const [buttons, setButtons] = useState<Array<{ type: 'QUICK_REPLY' | 'URL' | 'PHONE_NUMBER'; text: string; url?: string; phone_number?: string }>>(TEMPLATE_PRESETS[0].buttons);

  // Sample File Upload State (For DOCUMENT / IMAGE Meta Review)
  const [sampleFile, setSampleFile] = useState<File | null>(null);
  const [sampleFileBase64, setSampleFileBase64] = useState<string | null>(null);
  const [sampleFileName, setSampleFileName] = useState<string | null>(null);
  const [sampleFileSize, setSampleFileSize] = useState<string | null>(null);
  const [sampleFileMime, setSampleFileMime] = useState<string | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchTemplates = async () => {
    try {
      const res = await api.get('/meta/templates?status=all');
      setTemplates(res.data?.templates || []);
    } catch (e: any) {
      console.error('Failed to fetch templates:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchTemplates();
  }, []);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchTemplates();
  };

  const handleDelete = async (templateName: string, templateId?: string) => {
    if (!window.confirm(`Are you sure you want to delete template "${templateName}" from Meta? This cannot be undone.`)) {
      return;
    }

    setDeletingName(templateName);
    try {
      const queryParam = templateId ? `?hsm_id=${encodeURIComponent(templateId)}` : '';
      await api.delete(`/meta/templates/${encodeURIComponent(templateName)}${queryParam}`);
      await fetchTemplates();
      if (onTemplateCreated) onTemplateCreated();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete template from Meta.');
    } finally {
      setDeletingName(null);
    }
  };

  // Variable helpers
  const varMatches = bodyText.match(/\{\{\d+\}\}/g) || [];
  const uniqueVars = Array.from(new Set(varMatches));

  const handleAddVariable = () => {
    const nextNum = uniqueVars.length + 1;
    setBodyText(prev => `${prev} {{${nextNum}}}`);
    setBodyExamples(prev => ({
      ...prev,
      [`{{${nextNum}}}`]: `SampleVal${nextNum}`
    }));
  };

  const handleAddButton = (type: 'QUICK_REPLY' | 'URL' | 'PHONE_NUMBER') => {
    if (buttons.length >= 3) {
      alert('Meta allows up to 3 buttons per template.');
      return;
    }

    if (type === 'QUICK_REPLY') {
      setButtons([...buttons, { type: 'QUICK_REPLY', text: 'Yes, Confirm' }]);
    } else if (type === 'URL') {
      setButtons([...buttons, { type: 'URL', text: 'Visit Website', url: 'https://' }]);
    } else if (type === 'PHONE_NUMBER') {
      setButtons([...buttons, { type: 'PHONE_NUMBER', text: 'Call Us', phone_number: '+91' }]);
    }
  };

  const handleRemoveButton = (index: number) => {
    setButtons(buttons.filter((_, i) => i !== index));
  };

  // File Upload Handler (for Sample Document PDF / Sample Image)
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (headerType === 'DOCUMENT' && !file.name.toLowerCase().endsWith('.pdf')) {
      alert('Please upload a valid PDF document (.pdf) for verification.');
      return;
    }

    if (headerType === 'IMAGE' && !file.type.startsWith('image/')) {
      alert('Please upload a valid image file (JPG, PNG) for verification.');
      return;
    }

    setSampleFile(file);
    setSampleFileName(file.name);
    setSampleFileSize(`${(file.size / 1024).toFixed(1)} KB`);
    setSampleFileMime(file.type || (headerType === 'DOCUMENT' ? 'application/pdf' : 'image/jpeg'));

    const reader = new FileReader();
    reader.onload = () => {
      const b64 = reader.result as string;
      setSampleFileBase64(b64);
      if (headerType === 'IMAGE') {
        setImagePreviewUrl(b64);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleClearSampleFile = () => {
    setSampleFile(null);
    setSampleFileBase64(null);
    setSampleFileName(null);
    setSampleFileSize(null);
    setSampleFileMime(null);
    setImagePreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Preset Applicator
  const applyPreset = (preset: TemplatePreset) => {
    setName(preset.id);
    setCategory(preset.category);
    setLanguage(preset.language);
    setHeaderType(preset.headerType);
    setHeaderText(preset.headerText || '');
    setBodyText(preset.bodyText);
    setBodyExamples(preset.bodyExamples);
    setFooterText(preset.footerText || '');
    setButtons(preset.buttons);
    handleClearSampleFile();
    setShowPresetPicker(false);
  };

  const handleSubmitTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const cleanName = name.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (!cleanName) {
      setFormError('Please enter a valid template name (lowercase and underscores only).');
      return;
    }

    if (!bodyText.trim()) {
      setFormError('Template body text cannot be empty.');
      return;
    }

    const sampleVals = uniqueVars.map(v => (bodyExamples[v] || 'Sample').trim());

    setSubmitting(true);

    try {
      const payload: any = {
        name: cleanName,
        category,
        language,
        header_type: headerType,
        header_text: headerType === 'TEXT' ? headerText.trim() : undefined,
        body_text: bodyText.trim(),
        body_examples: sampleVals,
        sample_file_base64: sampleFileBase64 || undefined,
        sample_file_name: sampleFileName || undefined,
        sample_file_mime: sampleFileMime || undefined,
        footer_text: footerText.trim() || undefined,
        buttons: buttons.length > 0 ? buttons : undefined
      };

      const res = await api.post('/meta/templates', payload);
      setFormSuccess(res.data?.message || `Template '${cleanName}' submitted to Meta successfully! Status: ${res.data?.template?.status || 'PENDING'}`);

      // Refresh list
      fetchTemplates();
      if (onTemplateCreated) onTemplateCreated();

      setTimeout(() => {
        setShowCreateModal(false);
        setFormSuccess(null);
        setName('');
        handleClearSampleFile();
      }, 1600);
    } catch (err: any) {
      setFormError(err.response?.data?.error || err.message || 'Failed to submit template to Meta');
    } finally {
      setSubmitting(false);
    }
  };

  // Live WhatsApp Message Preview Interpolation
  let simulatedBody = bodyText;
  uniqueVars.forEach(v => {
    const val = bodyExamples[v] || v;
    simulatedBody = simulatedBody.split(v).join(val);
  });

  // Filter templates list
  const filteredTemplates = templates.filter(t => {
    const matchesSearch = t.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === 'ALL' || t.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* ─── Top Enterprise Banner ─────────────────────────────────────────── */}
      <div className="card" style={{ padding: '20px 24px' }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 16
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
              <div style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 4px 12px rgba(16, 185, 129, 0.25)'
              }}>
                <Sparkles size={20} />
              </div>
              <div>
                <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a', letterSpacing: '-0.02em', margin: 0 }}>
                  Meta Message Templates Studio
                </h2>
                <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 2 }}>
                  Create, verify with sample media attachments, and track official WhatsApp approval status in real-time.
                </div>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="btn btn-secondary"
              style={{ fontSize: '0.84rem', padding: '9px 15px', gap: 6 }}
            >
              <RefreshCw size={14} className={refreshing ? 'wa-spin' : ''} />
              <span>{refreshing ? 'Syncing...' : 'Refresh Status'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowPresetPicker(true);
                setShowCreateModal(true);
                setFormError(null);
                setFormSuccess(null);
              }}
              className="btn btn-secondary"
              style={{ fontSize: '0.84rem', padding: '9px 15px', gap: 6, borderColor: '#cbd5e1', background: '#f8fafc' }}
            >
              <Zap size={15} style={{ color: '#f59e0b' }} />
              <span>Predefined Library</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowPresetPicker(false);
                setShowCreateModal(true);
                setFormError(null);
                setFormSuccess(null);
              }}
              className="btn btn-primary"
              style={{ fontSize: '0.84rem', padding: '9px 18px', gap: 8 }}
            >
              <PlusCircle size={17} />
              <span>Create & Submit Template</span>
            </button>
          </div>
        </div>

        {/* Filter and Search Bar */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          marginTop: 18,
          paddingTop: 16,
          borderTop: '1px solid #f1f5f9'
        }}>
          <div style={{ position: 'relative', width: 300, maxWidth: '100%' }}>
            <Search size={15} style={{ position: 'absolute', left: 12, top: 11, color: '#94a3b8' }} />
            <input
              type="text"
              className="form-control"
              placeholder="Search templates by name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ paddingLeft: 34, fontSize: '0.82rem' }}
            />
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(['ALL', 'APPROVED', 'PENDING', 'REJECTED'] as const).map(st => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                style={{
                  padding: '6px 14px',
                  borderRadius: 20,
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  border: '1px solid',
                  cursor: 'pointer',
                  borderColor: statusFilter === st ? 'var(--accent-blue)' : '#e2e8f0',
                  background: statusFilter === st ? 'var(--accent-blue)' : '#ffffff',
                  color: statusFilter === st ? '#ffffff' : '#64748b',
                  transition: 'all 0.15s ease'
                }}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ─── Templates Table ──────────────────────────────────────────────── */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-responsive">
          <table className="custom-table">
            <thead>
              <tr>
                <th>Template Name & ID</th>
                <th>Category</th>
                <th>Language</th>
                <th>Meta Status</th>
                <th>Components</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 48, color: '#64748b' }}>
                    <Loader2 size={24} className="wa-spin" style={{ margin: '0 auto 8px', color: 'var(--accent-green)' }} />
                    <div style={{ fontWeight: 600 }}>Fetching templates from WhatsApp Cloud API...</div>
                  </td>
                </tr>
              ) : filteredTemplates.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: '#94a3b8', padding: 48 }}>
                    <MessageSquare size={36} style={{ margin: '0 auto 10px', opacity: 0.4 }} />
                    <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#475569' }}>No message templates found</div>
                    <div style={{ fontSize: '0.78rem', marginTop: 4 }}>
                      Click "+ Create & Submit Template" or select a preset from the Predefined Library.
                    </div>
                  </td>
                </tr>
              ) : (
                filteredTemplates.map(t => {
                  const isApproved = t.status === 'APPROVED' || t.status === 'ACTIVE';
                  const isPending = t.status === 'PENDING' || t.status === 'IN_APPEAL';
                  const isRejected = t.status === 'REJECTED';

                  const comps = t.components || [];
                  const hasHeader = comps.some((c: any) => c.type === 'HEADER');
                  const headerFormat = comps.find((c: any) => c.type === 'HEADER')?.format || 'TEXT';
                  const hasButtons = comps.some((c: any) => c.type === 'BUTTONS');

                  return (
                    <tr key={t.id || t.name}>
                      <td>
                        <div style={{ fontWeight: 700, color: '#0f172a', fontFamily: 'var(--font-mono)' }}>{t.name}</div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>ID: {t.id}</div>
                      </td>
                      <td>
                        <span className="badge badge-blue" style={{ fontSize: '0.7rem' }}>
                          {t.category}
                        </span>
                      </td>
                      <td style={{ fontSize: '0.8rem', color: '#334155', fontWeight: 600 }}>
                        {t.language}
                      </td>
                      <td>
                        {isApproved && (
                          <span className="badge badge-green" style={{ fontSize: '0.7rem', gap: 4 }}>
                            <CheckCircle2 size={12} />
                            <span>APPROVED</span>
                          </span>
                        )}
                        {isPending && (
                          <span className="badge badge-yellow" style={{ fontSize: '0.7rem', gap: 4 }}>
                            <Clock size={12} />
                            <span>PENDING REVIEW</span>
                          </span>
                        )}
                        {isRejected && (
                          <span className="badge badge-red" style={{ fontSize: '0.7rem', gap: 4 }}>
                            <XCircle size={12} />
                            <span>REJECTED</span>
                          </span>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '0.7rem', padding: '2px 6px', background: '#f1f5f9', color: '#475569', borderRadius: 4 }}>
                            Body
                          </span>
                          {hasHeader && (
                            <span style={{ fontSize: '0.7rem', padding: '2px 6px', background: 'var(--accent-blue-light)', color: 'var(--accent-blue)', borderRadius: 4 }}>
                              {headerFormat} Header
                            </span>
                          )}
                          {hasButtons && (
                            <span style={{ fontSize: '0.7rem', padding: '2px 6px', background: 'var(--accent-green-light)', color: 'var(--accent-green)', borderRadius: 4 }}>
                              Buttons
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          onClick={() => handleDelete(t.name, t.id)}
                          disabled={deletingName === t.name}
                          className="btn btn-danger"
                          style={{ padding: '5px 10px', fontSize: '0.74rem', gap: 4 }}
                          title="Delete template from Meta"
                        >
                          {deletingName === t.name ? (
                            <>
                              <Loader2 size={13} className="wa-spin" />
                              <span>Deleting...</span>
                            </>
                          ) : (
                            <>
                              <Trash2 size={13} />
                              <span>Delete</span>
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ─── MODAL: CREATE & SUBMIT TEMPLATE STUDIO ────────────────────────── */}
      {showCreateModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(15, 23, 42, 0.7)',
          backdropFilter: 'blur(5px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 100,
          padding: 16
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: 18,
            maxWidth: 1100,
            width: '100%',
            maxHeight: '94vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.3)',
            border: '1px solid #e2e8f0',
            overflow: 'hidden'
          }}>
            {/* Modal Top Header */}
            <div style={{
              padding: '16px 22px',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              background: '#f8fafc'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: 'var(--accent-green)',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <PlusCircle size={20} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                    Official Meta WhatsApp Template Studio
                  </h3>
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                    Upload verification sample assets (PDF / Image) & submit directly to WhatsApp Cloud API
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setShowPresetPicker(!showPresetPicker)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    background: showPresetPicker ? 'var(--accent-blue-light)' : '#ffffff',
                    color: showPresetPicker ? 'var(--accent-blue)' : '#475569',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6
                  }}
                >
                  <Zap size={14} style={{ color: '#f59e0b' }} />
                  <span>{showPresetPicker ? 'Hide Library' : 'Choose Preset'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 4 }}
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Predefined Presets Drawer */}
            {showPresetPicker && (
              <div style={{
                background: '#f1f5f9',
                padding: '14px 20px',
                borderBottom: '1px solid #e2e8f0',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                gap: 10,
                maxHeight: 220,
                overflowY: 'auto'
              }}>
                {TEMPLATE_PRESETS.map(p => {
                  const IconC = p.icon;
                  return (
                    <div
                      key={p.id}
                      onClick={() => applyPreset(p)}
                      style={{
                        background: '#ffffff',
                        border: '1px solid #cbd5e1',
                        borderRadius: 10,
                        padding: '10px 12px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 10,
                        transition: 'all 0.15s ease'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.borderColor = 'var(--accent-blue)';
                        e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,0,0,0.06)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.borderColor = '#cbd5e1';
                        e.currentTarget.style.boxShadow = 'none';
                      }}
                    >
                      <div style={{
                        width: 32,
                        height: 32,
                        borderRadius: 8,
                        background: 'var(--accent-blue-light)',
                        color: 'var(--accent-blue)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                      }}>
                        <IconC size={16} />
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#0f172a' }}>{p.title}</span>
                          <span style={{ fontSize: '0.65rem', padding: '1px 5px', borderRadius: 4, background: '#f1f5f9', color: '#64748b', fontWeight: 700 }}>
                            {p.category}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: 2, lineHeight: 1.3 }}>
                          {p.description}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Modal Body: Left Editor + Right Realistic WhatsApp Simulation */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
              overflowY: 'auto',
              flex: 1
            }}>
              {/* ─── LEFT: TEMPLATE CONFIGURATION FORM ─── */}
              <div style={{ padding: '20px 24px', borderRight: '1px solid #e2e8f0', overflowY: 'auto' }}>
                {formError && (
                  <div style={{
                    background: 'var(--accent-red-light)',
                    border: '1px solid var(--accent-red-border)',
                    borderRadius: 8,
                    padding: '10px 14px',
                    color: 'var(--accent-red)',
                    fontSize: '0.8rem',
                    marginBottom: 16,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8
                  }}>
                    <AlertCircle size={18} style={{ flexShrink: 0 }} />
                    <span>{formError}</span>
                  </div>
                )}

                {formSuccess && (
                  <div style={{
                    background: 'var(--accent-green-light)',
                    border: '1px solid var(--accent-green-border)',
                    borderRadius: 8,
                    padding: '10px 14px',
                    color: 'var(--accent-green)',
                    fontSize: '0.82rem',
                    marginBottom: 16,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8
                  }}>
                    <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
                    <span>{formSuccess}</span>
                  </div>
                )}

                <form onSubmit={handleSubmitTemplate}>
                  {/* Step 1: Template Identifier */}
                  <div className="form-group" style={{ marginBottom: 16 }}>
                    <label className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>
                      Template Name * (Lowercase & Underscores Only)
                    </label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. order_dispatch_update_2026"
                      value={name}
                      onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))}
                      required
                      style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem' }}
                    />
                    <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: 4 }}>
                      Auto-formatted identifier: <code>{name.toLowerCase().replace(/[^a-z0-9_]/g, '_') || 'template_name'}</code>
                    </div>
                  </div>

                  {/* Step 2: Category & Language */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
                    <div>
                      <label className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>Category *</label>
                      <select
                        className="form-control"
                        value={category}
                        onChange={(e: any) => setCategory(e.target.value)}
                        style={{ fontSize: '0.82rem' }}
                      >
                        <option value="UTILITY">UTILITY (Orders, Invoices, Alerts)</option>
                        <option value="MARKETING">MARKETING (Offers, Promos, Sales)</option>
                        <option value="AUTHENTICATION">AUTHENTICATION (OTPs, Security)</option>
                      </select>
                    </div>

                    <div>
                      <label className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>Language *</label>
                      <select
                        className="form-control"
                        value={language}
                        onChange={(e) => setLanguage(e.target.value)}
                        style={{ fontSize: '0.82rem' }}
                      >
                        <option value="en_US">English (United States)</option>
                        <option value="en_GB">English (United Kingdom)</option>
                        <option value="en">English (Global)</option>
                        <option value="hi">Hindi (हिंदी)</option>
                        <option value="gu">Gujarati (ગુજરાતી)</option>
                        <option value="mr">Marathi (मराठी)</option>
                        <option value="bn">Bengali (বাংলা)</option>
                        <option value="ta">Tamil (தமிழ்)</option>
                        <option value="te">Telugu (తెలుగు)</option>
                        <option value="es">Spanish (Español)</option>
                        <option value="pt_BR">Portuguese (Brasil)</option>
                        <option value="ar">Arabic (العربية)</option>
                        <option value="fr">French (Français)</option>
                        <option value="de">German (Deutsch)</option>
                      </select>
                    </div>
                  </div>

                  {/* Step 3: Header Configuration (with Real File Upload) */}
                  <div style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 12,
                    padding: '14px 16px',
                    marginBottom: 16
                  }}>
                    <label className="form-label" style={{ fontWeight: 700, fontSize: '0.82rem', marginBottom: 8, display: 'block' }}>
                      Header Media / Text (Optional)
                    </label>

                    {/* Header Type Selector Buttons */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(85px, 1fr))', gap: 8, marginBottom: 12 }}>
                      {(['NONE', 'TEXT', 'DOCUMENT', 'IMAGE'] as const).map(ht => (
                        <button
                          key={ht}
                          type="button"
                          onClick={() => {
                            setHeaderType(ht);
                            handleClearSampleFile();
                          }}
                          style={{
                            padding: '8px 10px',
                            borderRadius: 8,
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            border: '1px solid',
                            cursor: 'pointer',
                            borderColor: headerType === ht ? 'var(--accent-blue)' : '#cbd5e1',
                            background: headerType === ht ? 'var(--accent-blue-light)' : '#ffffff',
                            color: headerType === ht ? 'var(--accent-blue)' : '#475569',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6
                          }}
                        >
                          {ht === 'DOCUMENT' && <FileText size={14} />}
                          {ht === 'IMAGE' && <ImageIcon size={14} />}
                          <span>{ht}</span>
                        </button>
                      ))}
                    </div>

                    {/* Header Text Input */}
                    {headerType === 'TEXT' && (
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Header Title (e.g. Order Confirmation)"
                        value={headerText}
                        onChange={(e) => setHeaderText(e.target.value)}
                        style={{ fontSize: '0.82rem' }}
                      />
                    )}

                    {/* Header DOCUMENT: Real PDF File Upload Dropzone */}
                    {headerType === 'DOCUMENT' && (
                      <div style={{
                        border: '2px dashed #93c5fd',
                        borderRadius: 10,
                        padding: '14px 16px',
                        background: '#eff6ff',
                        textAlign: 'center'
                      }}>
                        <input
                          type="file"
                          ref={fileInputRef}
                          accept=".pdf,application/pdf"
                          onChange={handleFileChange}
                          style={{ display: 'none' }}
                        />

                        {sampleFileName ? (
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#ffffff', padding: '8px 12px', borderRadius: 8, border: '1px solid #bfdbfe' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <FileText size={20} style={{ color: '#dc2626' }} />
                              <div style={{ textAlign: 'left' }}>
                                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0f172a' }}>{sampleFileName}</div>
                                <div style={{ fontSize: '0.68rem', color: '#64748b' }}>{sampleFileSize} • Ready for Meta Approval</div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={handleClearSampleFile}
                              style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 4 }}
                              title="Remove file"
                            >
                              <X size={16} />
                            </button>
                          </div>
                        ) : (
                          <div>
                            <UploadCloud size={24} style={{ color: 'var(--accent-blue)', margin: '0 auto 6px' }} />
                            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1e3a8a' }}>
                              Upload Sample Invoice / Document PDF
                            </div>
                            <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: 2, marginBottom: 8 }}>
                              Required by Meta to verify template layout during approval review (.pdf, max 10MB)
                            </div>
                            <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                              <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="btn btn-secondary"
                                style={{ fontSize: '0.72rem', padding: '5px 12px', background: '#ffffff' }}
                              >
                                Browse PDF File
                              </button>
                              <span style={{ fontSize: '0.72rem', color: '#94a3b8', alignSelf: 'center' }}>or default sample will be used</span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Header IMAGE: Real Image File Upload Dropzone */}
                    {headerType === 'IMAGE' && (
                      <div style={{
                        border: '2px dashed #93c5fd',
                        borderRadius: 10,
                        padding: '14px 16px',
                        background: '#eff6ff',
                        textAlign: 'center'
                      }}>
                        <input
                          type="file"
                          ref={fileInputRef}
                          accept="image/png,image/jpeg,image/jpg"
                          onChange={handleFileChange}
                          style={{ display: 'none' }}
                        />

                        {sampleFileName ? (
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#ffffff', padding: '8px 12px', borderRadius: 8, border: '1px solid #bfdbfe' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              {imagePreviewUrl && (
                                <img
                                  src={imagePreviewUrl}
                                  alt="Preview"
                                  style={{ width: 36, height: 36, objectFit: 'cover', borderRadius: 6 }}
                                />
                              )}
                              <div style={{ textAlign: 'left' }}>
                                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0f172a' }}>{sampleFileName}</div>
                                <div style={{ fontSize: '0.68rem', color: '#64748b' }}>{sampleFileSize} • Image Header Sample</div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={handleClearSampleFile}
                              style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 4 }}
                            >
                              <X size={16} />
                            </button>
                          </div>
                        ) : (
                          <div>
                            <ImageIcon size={24} style={{ color: 'var(--accent-blue)', margin: '0 auto 6px' }} />
                            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1e3a8a' }}>
                              Upload Sample Promotional Banner Image
                            </div>
                            <div style={{ fontSize: '0.68rem', color: '#64748b', marginTop: 2, marginBottom: 8 }}>
                              Meta will review this image for branding compliance (JPG, PNG max 5MB)
                            </div>
                            <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                              <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="btn btn-secondary"
                                style={{ fontSize: '0.72rem', padding: '5px 12px', background: '#ffffff' }}
                              >
                                Browse Image
                              </button>
                              <span style={{ fontSize: '0.72rem', color: '#94a3b8', alignSelf: 'center' }}>or default banner will be used</span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Step 4: Message Body Text */}
                  <div className="form-group" style={{ marginBottom: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <label className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem', margin: 0 }}>
                        Message Body *
                      </label>
                      <button
                        type="button"
                        onClick={handleAddVariable}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'var(--accent-blue)',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4
                        }}
                      >
                        + Insert Variable {'{{' + (uniqueVars.length + 1) + '}}'}
                      </button>
                    </div>

                    <textarea
                      className="form-control"
                      rows={4}
                      value={bodyText}
                      onChange={(e) => setBodyText(e.target.value)}
                      placeholder="Enter message body here. Use {{1}}, {{2}} for dynamic customer attributes..."
                      required
                      style={{ fontSize: '0.82rem', lineHeight: 1.45 }}
                    />
                  </div>

                  {/* Step 5: Variable Sample Values for Meta Verification */}
                  {uniqueVars.length > 0 && (
                    <div style={{
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: 12,
                      padding: '12px 14px',
                      marginBottom: 16
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                        <ShieldCheck size={16} style={{ color: 'var(--accent-green)' }} />
                        <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#334155' }}>
                          Variable Sample Values (Required by Meta for Approval):
                        </span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
                        {uniqueVars.map(v => (
                          <div key={v}>
                            <label style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>Sample for {v}</label>
                            <input
                              type="text"
                              className="form-control"
                              value={bodyExamples[v] || ''}
                              onChange={(e) => setBodyExamples({ ...bodyExamples, [v]: e.target.value })}
                              placeholder="e.g. John Doe"
                              style={{ fontSize: '0.78rem', padding: '6px 8px' }}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Step 6: Footer Text */}
                  <div className="form-group" style={{ marginBottom: 16 }}>
                    <label className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem' }}>Footer Text (Optional)</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="e.g. Reply STOP to unsubscribe."
                      value={footerText}
                      onChange={(e) => setFooterText(e.target.value)}
                      style={{ fontSize: '0.82rem' }}
                    />
                  </div>

                  {/* Step 7: Buttons */}
                  <div className="form-group" style={{ marginBottom: 20 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <label className="form-label" style={{ fontWeight: 700, fontSize: '0.8rem', margin: 0 }}>
                        Call-to-Action & Quick Reply Buttons (Max 3)
                      </label>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          onClick={() => handleAddButton('QUICK_REPLY')}
                          disabled={buttons.length >= 3}
                          className="btn btn-secondary"
                          style={{ padding: '4px 8px', fontSize: '0.7rem' }}
                        >
                          + Quick Reply
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddButton('URL')}
                          disabled={buttons.length >= 3}
                          className="btn btn-secondary"
                          style={{ padding: '4px 8px', fontSize: '0.7rem' }}
                        >
                          + Website URL
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddButton('PHONE_NUMBER')}
                          disabled={buttons.length >= 3}
                          className="btn btn-secondary"
                          style={{ padding: '4px 8px', fontSize: '0.7rem' }}
                        >
                          + Phone Call
                        </button>
                      </div>
                    </div>

                    {buttons.map((b, idx) => (
                      <div key={idx} style={{
                        display: 'flex',
                        gap: 8,
                        alignItems: 'center',
                        marginBottom: 8,
                        background: '#f8fafc',
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: '1px solid #e2e8f0'
                      }}>
                        <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--accent-blue)', minWidth: 70 }}>
                          {b.type === 'QUICK_REPLY' ? 'Quick Reply' : b.type === 'URL' ? 'URL Link' : 'Call'}
                        </span>
                        <input
                          type="text"
                          className="form-control"
                          placeholder="Button Text"
                          value={b.text}
                          onChange={(e) => {
                            const newB = [...buttons];
                            newB[idx].text = e.target.value;
                            setButtons(newB);
                          }}
                          style={{ fontSize: '0.78rem', flex: 1 }}
                        />
                        {b.type === 'URL' && (
                          <input
                            type="text"
                            className="form-control"
                            placeholder="https://example.com"
                            value={b.url || ''}
                            onChange={(e) => {
                              const newB = [...buttons];
                              newB[idx].url = e.target.value;
                              setButtons(newB);
                            }}
                            style={{ fontSize: '0.78rem', flex: 1.5 }}
                          />
                        )}
                        {b.type === 'PHONE_NUMBER' && (
                          <input
                            type="text"
                            className="form-control"
                            placeholder="+919876543210"
                            value={b.phone_number || ''}
                            onChange={(e) => {
                              const newB = [...buttons];
                              newB[idx].phone_number = e.target.value;
                              setButtons(newB);
                            }}
                            style={{ fontSize: '0.78rem', flex: 1.2 }}
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveButton(idx)}
                          style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: 4 }}
                        >
                          <X size={15} />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Submission Action */}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 14, borderTop: '1px solid #e2e8f0' }}>
                    <button
                      type="button"
                      onClick={() => setShowCreateModal(false)}
                      className="btn btn-secondary"
                      style={{ fontSize: '0.82rem', padding: '9px 16px' }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="btn btn-primary"
                      style={{ fontSize: '0.84rem', padding: '9px 22px', gap: 8 }}
                    >
                      {submitting ? (
                        <>
                          <Loader2 size={16} className="wa-spin" />
                          <span>Uploading Media & Submitting to Meta...</span>
                        </>
                      ) : (
                        <>
                          <Send size={15} />
                          <span>Submit Template to Meta</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>

              {/* ─── RIGHT: REALISTIC WHATSAPP CHAT SIMULATION ─── */}
              <div style={{
                background: '#e5ddd5',
                padding: '24px 20px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                overflowY: 'auto'
              }}>
                <div style={{
                  width: '100%',
                  maxWidth: 360,
                  borderRadius: 22,
                  boxShadow: '0 12px 30px rgba(0,0,0,0.18)',
                  overflow: 'hidden',
                  border: '8px solid #1e293b',
                  background: '#efeae2'
                }}>
                  {/* WhatsApp Phone Top App Bar */}
                  <div style={{
                    background: '#075e54',
                    color: '#ffffff',
                    padding: '12px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10
                  }}>
                    <div style={{
                      width: 32,
                      height: 32,
                      borderRadius: '50%',
                      background: '#25d366',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#ffffff',
                      fontWeight: 800,
                      fontSize: '0.85rem'
                    }}>
                      W
                    </div>
                    <div>
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span>Logic First Technologies</span>
                        <CheckCircle2 size={13} style={{ fill: '#34d399', color: '#075e54' }} />
                      </div>
                      <div style={{ fontSize: '0.65rem', color: '#cbd5e1' }}>Official Business Account</div>
                    </div>
                  </div>

                  {/* Chat Area */}
                  <div style={{ padding: '16px 12px', minHeight: 340 }}>
                    {/* Timestamp Center Pill */}
                    <div style={{ textAlign: 'center', marginBottom: 12 }}>
                      <span style={{
                        background: '#e2d9ce',
                        color: '#54656f',
                        fontSize: '0.65rem',
                        padding: '3px 8px',
                        borderRadius: 6,
                        fontWeight: 600
                      }}>
                        TODAY
                      </span>
                    </div>

                    {/* WhatsApp Bubble */}
                    <div style={{
                      background: '#ffffff',
                      borderRadius: '4px 14px 14px 14px',
                      padding: 10,
                      boxShadow: '0 1px 2px rgba(0,0,0,0.12)',
                      position: 'relative'
                    }}>
                      {/* Simulation: Header Document */}
                      {headerType === 'DOCUMENT' && (
                        <div style={{
                          background: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          borderRadius: 8,
                          padding: '10px 12px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          marginBottom: 8
                        }}>
                          <div style={{
                            width: 34,
                            height: 38,
                            borderRadius: 6,
                            background: '#fee2e2',
                            color: '#dc2626',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                          }}>
                            <FileText size={20} />
                          </div>
                          <div style={{ overflow: 'hidden' }}>
                            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                              {sampleFileName || 'Invoice_Document.pdf'}
                            </div>
                            <div style={{ fontSize: '0.66rem', color: '#64748b' }}>
                              {sampleFileSize || '298 KB'} • PDF Attachment
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Simulation: Header Image */}
                      {headerType === 'IMAGE' && (
                        <div style={{ marginBottom: 8, borderRadius: 8, overflow: 'hidden' }}>
                          <img
                            src={imagePreviewUrl || 'https://images.unsplash.com/photo-1579202673506-ca3ce28943ef?w=600'}
                            alt="Header Sample"
                            style={{ width: '100%', height: 140, objectFit: 'cover', display: 'block' }}
                          />
                        </div>
                      )}

                      {/* Simulation: Header Text */}
                      {headerType === 'TEXT' && headerText && (
                        <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#0f172a', marginBottom: 6 }}>
                          {headerText}
                        </div>
                      )}

                      {/* Simulation: Message Body */}
                      <div style={{
                        fontSize: '0.8rem',
                        color: '#111b21',
                        lineHeight: 1.45,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word'
                      }}>
                        {simulatedBody || 'Type your message body on the left...'}
                      </div>

                      {/* Simulation: Footer Text */}
                      {footerText && (
                        <div style={{ fontSize: '0.68rem', color: '#667781', marginTop: 6 }}>
                          {footerText}
                        </div>
                      )}

                      {/* Timestamp & Delivered Ticks */}
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'flex-end',
                        gap: 3,
                        fontSize: '0.62rem',
                        color: '#667781',
                        marginTop: 4
                      }}>
                        <span>10:45 AM</span>
                        <span style={{ color: '#53bdeb' }}>✓✓</span>
                      </div>
                    </div>

                    {/* Simulation: Interactive Buttons Stack */}
                    {buttons.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                        {buttons.map((b, idx) => (
                          <div
                            key={idx}
                            style={{
                              background: '#ffffff',
                              borderRadius: 8,
                              padding: '8px 10px',
                              textAlign: 'center',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              color: '#00a884',
                              boxShadow: '0 1px 2px rgba(0,0,0,0.1)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 6
                            }}
                          >
                            {b.type === 'URL' && <ExternalLink size={13} />}
                            {b.type === 'PHONE_NUMBER' && <Phone size={13} />}
                            {b.type === 'QUICK_REPLY' && <MessageSquare size={13} />}
                            <span>{b.text || 'Button'}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
