import React, { useState, useEffect } from 'react';
import {
  Send,
  Sparkles,
  FileText,
  Upload,
  Users,
  Clock,
  Loader2,
  CheckCircle2,
  AlertCircle,
  FileCheck
} from 'lucide-react';
import api from '../services/api';

interface TemplateCampaignStudioProps {
  onCampaignComplete?: () => void;
  onGoToTemplatesManager?: () => void;
}

export const TemplateCampaignStudio: React.FC<TemplateCampaignStudioProps> = ({
  onCampaignComplete,
  onGoToTemplatesManager
}) => {
  const [templates, setTemplates] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [fetchingTemplates, setFetchingTemplates] = useState(false);

  // Campaign State
  const [campaignName, setCampaignName] = useState('');
  const [selectedTemplateName, setSelectedTemplateName] = useState('');
  const [selectedLanguage, setSelectedLanguage] = useState('en');
  const [variables, setVariables] = useState<{ [key: string]: string }>({});

  // Media Attachment
  const [mediaPayload, setMediaPayload] = useState<string | null>(null);
  const [mediaFilename, setMediaFilename] = useState<string>('');

  // Target Audience
  const [targetSource, setTargetSource] = useState<'group' | 'direct'>('group');
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [directNumbers, setDirectNumbers] = useState<string>('');

  // Result summary
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  // Fetch approved templates and contact groups
  const loadData = async () => {
    setFetchingTemplates(true);
    try {
      const [tmplRes, grpRes] = await Promise.all([
        api.get('/meta/templates').catch(() => ({ data: { templates: [] } })),
        api.get('/contacts/groups').catch(() => ({ data: { groups: [] } }))
      ]);

      const tmpls = tmplRes.data?.templates || [];
      setTemplates(tmpls);
      if (tmpls.length > 0 && !selectedTemplateName) {
        setSelectedTemplateName(tmpls[0].name);
        setSelectedLanguage(tmpls[0].language || 'en');
      }

      setGroups(grpRes.data?.groups || []);
      if (grpRes.data?.groups?.length > 0 && !selectedGroupId) {
        setSelectedGroupId(String(grpRes.data.groups[0].id));
      }
    } catch (e) {
      console.error(e);
    } finally {
      setFetchingTemplates(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const selectedTemplate = templates.find(t => t.name === selectedTemplateName);

  // Extract variables from body text (e.g. {{1}}, {{2}})
  const bodyComponent = selectedTemplate?.components?.find((c: any) => c.type === 'BODY');
  const bodyText = bodyComponent?.text || '';
  const variableMatches = bodyText.match(/\{\{\d+\}\}/g) || [];
  const uniqueVars: string[] = Array.from(new Set(variableMatches));

  // Check if template has HEADER component with MEDIA (IMAGE or DOCUMENT)
  const headerComponent = selectedTemplate?.components?.find((c: any) => c.type === 'HEADER');
  const hasHeaderMedia = headerComponent?.format === 'IMAGE' || headerComponent?.format === 'DOCUMENT';

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setMediaFilename(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setMediaPayload(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTemplateName) {
      setError('Please select an approved WhatsApp template.');
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      // Build recipients
      let recipientsPayload: any[] = [];
      if (targetSource === 'direct') {
        const lines = directNumbers.split(/[\n,]+/).map(s => s.trim()).filter(Boolean);
        recipientsPayload = lines.map(phone => ({
          to: phone,
          name: 'Customer',
          variables: uniqueVars.map(v => variables[v] || 'Val')
        }));

        if (recipientsPayload.length === 0) {
          throw new Error('Please enter at least one recipient phone number');
        }
      }

      // Build components payload
      const components: any[] = [];

      // Header component
      if (hasHeaderMedia && mediaPayload) {
        if (headerComponent.format === 'DOCUMENT') {
          components.push({
            type: 'header',
            parameters: [{ type: 'document', document: { filename: mediaFilename } }]
          });
        } else {
          components.push({
            type: 'header',
            parameters: [{ type: 'image', image: {} }]
          });
        }
      }

      // Body parameters
      if (uniqueVars.length > 0) {
        components.push({
          type: 'body',
          parameters: uniqueVars.map(v => ({
            type: 'text',
            text: variables[v] || 'Info'
          }))
        });
      }

      const res = await api.post('/campaigns/dispatch', {
        campaign_name: campaignName.trim() || `${selectedTemplateName.toUpperCase()} Campaign (${new Date().toLocaleTimeString()})`,
        message_type: 'template',
        target_source: targetSource,
        group_id: targetSource === 'group' ? selectedGroupId : undefined,
        recipients: targetSource === 'direct' ? recipientsPayload : undefined,
        template_name: selectedTemplateName,
        template_language: selectedLanguage,
        template_components: components,
        media_payload: mediaPayload,
        media_filename: mediaFilename,
        delay_ms: 150 // 150ms high throughput for Cloud API
      });

      setResult(res.data?.summary);
      if (onCampaignComplete) onCampaignComplete();
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Dispatch failed');
    } finally {
      setLoading(false);
    }
  };

  // Compile preview text
  let previewText = bodyText;
  uniqueVars.forEach(v => {
    const val = variables[v] || `[${v}]`;
    previewText = previewText.replace(v, val);
  });

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 20 }}>
      {/* Studio Form */}
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: 'var(--accent-green-light)',
              color: 'var(--accent-green)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Sparkles size={18} />
            </div>
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
                Meta Template Campaign Studio
              </h3>
              <p style={{ fontSize: '0.74rem', color: '#64748b' }}>
                Official WhatsApp Business Templates &bull; 200ms Fast Throttle
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadData}
            disabled={fetchingTemplates}
            className="btn btn-secondary"
            style={{ fontSize: '0.74rem', padding: '6px 10px' }}
          >
            {fetchingTemplates ? 'Refreshing...' : 'Refresh Templates'}
          </button>
        </div>

        {error && (
          <div style={{
            background: 'var(--accent-red-light)',
            border: '1px solid var(--accent-red-border)',
            borderRadius: 8,
            padding: '10px 12px',
            color: 'var(--accent-red)',
            fontSize: '0.8rem',
            marginBottom: 14,
            display: 'flex',
            alignItems: 'center',
            gap: 8
          }}>
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div style={{
            background: 'var(--accent-green-light)',
            border: '1px solid var(--accent-green-border)',
            borderRadius: 8,
            padding: '12px 14px',
            color: 'var(--accent-green)',
            fontSize: '0.82rem',
            marginBottom: 14,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CheckCircle2 size={18} />
              <span>
                <strong>Campaign Finished!</strong> Sent: {result.sent} &bull; Failed: {result.failed}
              </span>
            </div>
          </div>
        )}

        <form onSubmit={handleDispatch}>
          <div className="form-group">
            <label className="form-label">Campaign Name</label>
            <input
              type="text"
              className="form-control"
              placeholder="e.g. Diwali Offer Blast 2026"
              value={campaignName}
              onChange={(e) => setCampaignName(e.target.value)}
            />
          </div>

          {/* Template Dropdown */}
          <div className="form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label className="form-label" style={{ margin: 0 }}>Select Approved Meta Template *</label>
              {onGoToTemplatesManager && (
                <button
                  type="button"
                  onClick={onGoToTemplatesManager}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--accent-blue)',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    textDecoration: 'underline'
                  }}
                >
                  + Create New Template
                </button>
              )}
            </div>
            {templates.length === 0 ? (
              <div style={{
                padding: '14px',
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: 8,
                fontSize: '0.8rem',
                color: '#64748b',
                display: 'flex',
                flexDirection: 'column',
                gap: 8
              }}>
                <div>No approved templates found in your WABA account.</div>
                {onGoToTemplatesManager && (
                  <button
                    type="button"
                    onClick={onGoToTemplatesManager}
                    className="btn btn-primary"
                    style={{ alignSelf: 'flex-start', fontSize: '0.76rem', padding: '6px 12px' }}
                  >
                    + Create & Submit Template Now
                  </button>
                )}
              </div>
            ) : (
              <select
                className="form-control"
                value={selectedTemplateName}
                onChange={(e) => {
                  setSelectedTemplateName(e.target.value);
                  const t = templates.find(x => x.name === e.target.value);
                  if (t) setSelectedLanguage(t.language || 'en');
                  setVariables({});
                }}
                required
              >
                {templates.map(t => (
                  <option key={t.id || t.name} value={t.name}>
                    {t.name} ({t.category || 'MARKETING'} &bull; {t.language})
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Dynamic Variables Inputs */}
          {uniqueVars.length > 0 && (
            <div style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 10,
              padding: '12px 14px',
              marginBottom: 14
            }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: 8 }}>
                Template Variables Replacement:
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
                {uniqueVars.map(v => (
                  <div key={v}>
                    <label style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b' }}>Variable {v}</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder={`Value for ${v}`}
                      value={variables[v] || ''}
                      onChange={(e) => setVariables({ ...variables, [v]: e.target.value })}
                      style={{ fontSize: '0.8rem', padding: '6px 10px' }}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Header Attachment if supported */}
          {hasHeaderMedia && (
            <div className="form-group">
              <label className="form-label">
                Header Attachment ({headerComponent.format === 'DOCUMENT' ? 'PDF Document' : 'Image'})
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <input
                  type="file"
                  accept={headerComponent.format === 'DOCUMENT' ? '.pdf' : 'image/*'}
                  onChange={handleFileUpload}
                  style={{ fontSize: '0.8rem' }}
                />
                {mediaFilename && (
                  <span style={{ fontSize: '0.75rem', color: 'var(--accent-green)', fontWeight: 600 }}>
                    Selected: {mediaFilename}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Audience Selection */}
          <div className="form-group">
            <label className="form-label">Target Audience</label>
            <div style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
              <button
                type="button"
                onClick={() => setTargetSource('group')}
                className={`btn ${targetSource === 'group' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ flex: 1, fontSize: '0.78rem', padding: '8px' }}
              >
                <Users size={14} />
                <span>Contact Group</span>
              </button>
              <button
                type="button"
                onClick={() => setTargetSource('direct')}
                className={`btn ${targetSource === 'direct' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ flex: 1, fontSize: '0.78rem', padding: '8px' }}
              >
                <Upload size={14} />
                <span>Direct Numbers / Paste</span>
              </button>
            </div>

            {targetSource === 'group' ? (
              <select
                className="form-control"
                value={selectedGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
              >
                {groups.map(g => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.contact_count || 0} contacts)
                  </option>
                ))}
              </select>
            ) : (
              <textarea
                className="form-control"
                placeholder="Enter numbers separated by line or commas (e.g. 919876543210, 919876543211)..."
                rows={4}
                value={directNumbers}
                onChange={(e) => setDirectNumbers(e.target.value)}
                style={{ fontSize: '0.8rem', fontFamily: 'var(--font-mono)' }}
              />
            )}
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', padding: '12px', fontSize: '0.9rem', marginTop: 10 }}
            disabled={loading || templates.length === 0}
          >
            {loading ? (
              <>
                <Loader2 size={18} className="wa-spin" />
                <span>Dispatching Bulk Campaign via Meta...</span>
              </>
            ) : (
              <>
                <Send size={18} />
                <span>Dispatch Campaign (Fast Throttle)</span>
              </>
            )}
          </button>
        </form>
      </div>

      {/* Live WhatsApp Preview */}
      <div className="card" style={{ background: '#f8fafc' }}>
        <h3 style={{ fontSize: '0.9rem', fontWeight: 800, color: '#334155', marginBottom: 12 }}>
          Live Message Preview
        </h3>

        <div style={{
          background: '#e5ddd5',
          borderRadius: 14,
          padding: 16,
          minHeight: 320,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-start',
          backgroundImage: 'radial-gradient(#d1d7db 1px, transparent 1px)',
          backgroundSize: '16px 16px'
        }}>
          {selectedTemplate ? (
            <div style={{
              maxWidth: '85%',
              background: '#ffffff',
              borderRadius: 12,
              padding: '12px 14px',
              boxShadow: '0 1px 3px rgba(0,0,0,0.12)',
              alignSelf: 'flex-start'
            }}>
              {/* Header preview */}
              {hasHeaderMedia && (
                <div style={{
                  background: '#f1f5f9',
                  borderRadius: 8,
                  padding: 16,
                  textAlign: 'center',
                  marginBottom: 10,
                  fontSize: '0.78rem',
                  color: '#64748b'
                }}>
                  {mediaFilename ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, color: 'var(--accent-green)' }}>
                      <FileCheck size={18} />
                      <strong>{mediaFilename}</strong>
                    </div>
                  ) : (
                    <span>[Header Attachment: {headerComponent.format}]</span>
                  )}
                </div>
              )}

              {/* Body text */}
              <div style={{ fontSize: '0.84rem', color: '#0f172a', whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>
                {previewText || 'Select a template to view content...'}
              </div>

              {/* Time indicator */}
              <div style={{ fontSize: '0.64rem', color: '#94a3b8', textAlign: 'right', marginTop: 6 }}>
                {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} &bull; Delivered
              </div>
            </div>
          ) : (
            <div style={{ margin: 'auto', textAlign: 'center', color: '#94a3b8', fontSize: '0.84rem' }}>
              No template selected
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
