import React, { useState, useEffect } from 'react';
import { History, CheckCircle2, XCircle, RefreshCw, Loader2, Search, Filter, Download, Trash2, Eye, MessageSquare, TrendingUp, AlertCircle, ArrowUpDown } from 'lucide-react';
import api from '../services/api';

export const CampaignHistory: React.FC = () => {
  // Navigation View: 'campaigns' | 'logs'
  const [activeView, setActiveView] = useState<'campaigns' | 'logs'>('campaigns');

  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [stats, setStats] = useState({
    total_campaigns: 0,
    total_recipients: 0,
    total_sent: 0,
    total_failed: 0
  });

  const [loading, setLoading] = useState(false);
  const [logsLoading, setLogsLoading] = useState(false);

  // Filters & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedCampaignId, setSelectedCampaignId] = useState<number | null>(null);

  // Load Campaigns & Stats
  const loadCampaigns = async () => {
    setLoading(true);
    try {
      const res = await api.get('/campaigns');
      setCampaigns(res.data?.campaigns || []);
      if (res.data?.stats) {
        setStats(res.data.stats);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  // Load Message-Level Detailed Logs
  const loadLogs = async (campaignId?: number | null) => {
    setLogsLoading(true);
    try {
      let url = '/campaigns/logs?limit=300';
      if (campaignId) url += `&campaign_id=${campaignId}`;
      if (statusFilter && statusFilter !== 'all') url += `&status=${statusFilter}`;
      if (searchTerm.trim()) url += `&search=${encodeURIComponent(searchTerm.trim())}`;

      const res = await api.get(url);
      setLogs(res.data?.logs || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLogsLoading(false);
    }
  };

  useEffect(() => {
    loadCampaigns();
    loadLogs(selectedCampaignId);

    // Auto-refresh history every 10 seconds
    const interval = setInterval(() => {
      loadCampaigns();
      if (activeView === 'logs') {
        loadLogs(selectedCampaignId);
      }
    }, 10000);

    return () => clearInterval(interval);
  }, [activeView, selectedCampaignId, statusFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeView === 'logs') {
      loadLogs(selectedCampaignId);
    }
  };

  const handleViewCampaignLogs = (cId: number) => {
    setSelectedCampaignId(cId);
    setActiveView('logs');
  };

  const handleDeleteCampaign = async (cId: number) => {
    if (!window.confirm('Are you sure you want to delete this campaign and its delivery logs?')) return;
    try {
      await api.delete(`/campaigns/${cId}`);
      loadCampaigns();
      if (selectedCampaignId === cId) {
        setSelectedCampaignId(null);
      }
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete campaign');
    }
  };

  // Export Delivery Logs to CSV
  const exportToCSV = () => {
    const dataToExport = logs.length > 0 ? logs : campaigns;
    if (dataToExport.length === 0) {
      alert('No data available to export.');
      return;
    }

    let csvContent = 'data:text/csv;charset=utf-8,';

    if (activeView === 'logs') {
      csvContent += 'Log ID,Campaign Name,Recipient Phone,Status,Meta Message ID,Error Message,Sent At\n';
      logs.forEach(l => {
        const row = [
          l.id,
          `"${(l.campaign_name || '').replace(/"/g, '""')}"`,
          `"${l.recipient_phone}"`,
          l.message_status,
          `"${l.meta_message_id || ''}"`,
          `"${(l.error_message || '').replace(/"/g, '""')}"`,
          `"${new Date(l.sent_at).toLocaleString()}"`
        ];
        csvContent += row.join(',') + '\n';
      });
    } else {
      csvContent += 'Campaign ID,Campaign Name,Type/Template,Total Recipients,Sent,Failed,Status,Created At\n';
      campaigns.forEach(c => {
        const row = [
          c.id,
          `"${(c.name || '').replace(/"/g, '""')}"`,
          `"${c.template_name || c.message_type}"`,
          c.total_recipients,
          c.sent_count,
          c.failed_count,
          c.status,
          `"${new Date(c.created_at).toLocaleString()}"`
        ];
        csvContent += row.join(',') + '\n';
      });
    }

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `WhatsApp_SMS_History_${activeView}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Filtered campaigns for display
  const filteredCampaigns = campaigns.filter(c => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    return (
      (c.name && c.name.toLowerCase().includes(term)) ||
      (c.template_name && c.template_name.toLowerCase().includes(term))
    );
  });

  const successRate = stats.total_recipients > 0
    ? Math.round((stats.total_sent / stats.total_recipients) * 100)
    : 100;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* ─── Top Stats Row ─────────────────────────────────────────────────── */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
        gap: 16
      }}>
        {/* Total Campaigns */}
        <div className="card" style={{ padding: '18px 20px', display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            background: 'var(--accent-blue-light)',
            color: 'var(--accent-blue)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <MessageSquare size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Total Campaigns
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#0f172a' }}>
              {stats.total_campaigns.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Total Sent SMS */}
        <div className="card" style={{ padding: '18px 20px', display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            background: 'var(--accent-green-light)',
            color: 'var(--accent-green)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <CheckCircle2 size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Successfully Sent
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#059669' }}>
              {stats.total_sent.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Total Failed */}
        <div className="card" style={{ padding: '18px 20px', display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            background: stats.total_failed > 0 ? 'var(--accent-red-light)' : '#f8fafc',
            color: stats.total_failed > 0 ? 'var(--accent-red)' : '#94a3b8',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <XCircle size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Failed Dispatches
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 800, color: stats.total_failed > 0 ? '#dc2626' : '#64748b' }}>
              {stats.total_failed.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Success Delivery Rate */}
        <div className="card" style={{ padding: '18px 20px', display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            background: 'var(--accent-green-light)',
            color: 'var(--accent-green)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <TrendingUp size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Delivery Rate
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#0f172a' }}>
              {successRate}%
            </div>
          </div>
        </div>
      </div>

      {/* ─── Main Reports Card ────────────────────────────────────────────── */}
      <div className="card">
        {/* Header & View Switcher */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 14,
          marginBottom: 20
        }}>
          {/* Left View Switcher Tabs */}
          <div style={{
            display: 'flex',
            background: '#f1f5f9',
            padding: 4,
            borderRadius: 12,
            gap: 4
          }}>
            <button
              type="button"
              onClick={() => {
                setActiveView('campaigns');
                setSelectedCampaignId(null);
              }}
              style={{
                padding: '8px 16px',
                borderRadius: 8,
                border: 'none',
                background: activeView === 'campaigns' ? '#ffffff' : 'transparent',
                color: activeView === 'campaigns' ? '#0f172a' : '#64748b',
                fontWeight: 700,
                fontSize: '0.82rem',
                cursor: 'pointer',
                boxShadow: activeView === 'campaigns' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                transition: 'all 0.2s'
              }}
            >
              Campaigns Summary ({campaigns.length})
            </button>

            <button
              type="button"
              onClick={() => setActiveView('logs')}
              style={{
                padding: '8px 16px',
                borderRadius: 8,
                border: 'none',
                background: activeView === 'logs' ? '#ffffff' : 'transparent',
                color: activeView === 'logs' ? '#0f172a' : '#64748b',
                fontWeight: 700,
                fontSize: '0.82rem',
                cursor: 'pointer',
                boxShadow: activeView === 'logs' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                transition: 'all 0.2s'
              }}
            >
              Recipient Delivery Logs ({logs.length})
            </button>
          </div>

          {/* Right Action Buttons */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {/* Export CSV */}
            <button
              type="button"
              onClick={exportToCSV}
              className="btn btn-secondary"
              style={{ fontSize: '0.8rem', padding: '8px 14px', gap: 6 }}
              title="Download delivery reports as CSV spreadsheet"
            >
              <Download size={15} />
              <span>Export CSV</span>
            </button>

            {/* Refresh */}
            <button
              type="button"
              onClick={() => {
                loadCampaigns();
                if (activeView === 'logs') loadLogs(selectedCampaignId);
              }}
              disabled={loading || logsLoading}
              className="btn btn-secondary"
              style={{ fontSize: '0.8rem', padding: '8px 14px', gap: 6 }}
            >
              <RefreshCw size={14} className={loading || logsLoading ? 'wa-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* ─── Search & Filter Toolbar ─────────────────────────────────────── */}
        <div style={{
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: 14,
          padding: '12px 16px',
          marginBottom: 18,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12
        }}>
          {/* Search Box */}
          <form onSubmit={handleSearchSubmit} style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 240 }}>
            <div style={{ position: 'relative', width: '100%' }}>
              <input
                type="text"
                className="form-control"
                placeholder={activeView === 'logs' ? 'Search by phone number or Meta ID...' : 'Search campaign name...'}
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                style={{ paddingLeft: 34, fontSize: '0.84rem' }}
              />
              <Search size={16} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
            </div>
            <button type="submit" className="btn btn-secondary" style={{ padding: '8px 14px', fontSize: '0.8rem' }}>
              Search
            </button>
          </form>

          {/* Filters for Logs view */}
          {activeView === 'logs' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              {selectedCampaignId && (
                <div style={{
                  background: 'var(--accent-blue-light)',
                  color: 'var(--accent-blue)',
                  padding: '4px 10px',
                  borderRadius: 8,
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6
                }}>
                  <span>Campaign #{selectedCampaignId}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedCampaignId(null)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--accent-blue)', padding: 0 }}
                  >
                    &times;
                  </button>
                </div>
              )}

              <select
                className="form-control"
                style={{ width: 'auto', padding: '7px 12px', fontSize: '0.8rem' }}
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
              >
                <option value="all">All Delivery Statuses</option>
                <option value="sent">Sent (Dispatched)</option>
                <option value="delivered">Delivered to Device</option>
                <option value="read">Read by Recipient</option>
                <option value="failed">Failed Delivery</option>
              </select>
            </div>
          )}
        </div>

        {/* ─── TAB A: CAMPAIGNS SUMMARY TABLE ──────────────────────────────── */}
        {activeView === 'campaigns' && (
          <div className="table-responsive">
            <table className="custom-table">
              <thead>
                <tr>
                  <th>Campaign Name</th>
                  <th>Message Type</th>
                  <th>Recipients</th>
                  <th>Sent</th>
                  <th>Failed</th>
                  <th>Delivery Progress</th>
                  <th>Date & Time</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: 40, color: '#64748b' }}>
                      <Loader2 size={24} className="wa-spin" style={{ margin: '0 auto 8px', color: 'var(--accent-green)' }} />
                      <div>Loading campaign history...</div>
                    </td>
                  </tr>
                ) : filteredCampaigns.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', color: '#94a3b8', padding: 40 }}>
                      <History size={36} style={{ margin: '0 auto 10px', opacity: 0.5 }} />
                      <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>No campaign records found</div>
                      <div style={{ fontSize: '0.78rem', marginTop: 4 }}>
                        Launch your first WhatsApp broadcast from the Template Campaign Studio.
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredCampaigns.map(c => {
                    const cSuccess = c.total_recipients > 0 ? Math.round((c.sent_count / c.total_recipients) * 100) : 0;
                    return (
                      <tr key={c.id}>
                        <td>
                          <div style={{ fontWeight: 700, color: '#0f172a' }}>{c.name}</div>
                          <div style={{ fontSize: '0.72rem', color: '#64748b' }}>ID: #{c.id}</div>
                        </td>
                        <td>
                          <span className="badge badge-blue" style={{ textTransform: 'uppercase', fontSize: '0.7rem' }}>
                            {c.template_name || c.message_type}
                          </span>
                        </td>
                        <td style={{ fontWeight: 700 }}>
                          {c.total_recipients.toLocaleString()}
                        </td>
                        <td style={{ color: '#059669', fontWeight: 700 }}>
                          {c.sent_count.toLocaleString()}
                        </td>
                        <td style={{ color: c.failed_count > 0 ? '#dc2626' : '#64748b', fontWeight: 700 }}>
                          {c.failed_count.toLocaleString()}
                        </td>
                        <td style={{ minWidth: 140 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div style={{
                              flex: 1,
                              height: 6,
                              borderRadius: 4,
                              background: '#e2e8f0',
                              overflow: 'hidden'
                            }}>
                              <div style={{
                                width: `${cSuccess}%`,
                                height: '100%',
                                background: c.failed_count > 0 ? '#f59e0b' : '#10b981',
                                borderRadius: 4
                              }} />
                            </div>
                            <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569' }}>
                              {cSuccess}%
                            </span>
                          </div>
                        </td>
                        <td style={{ fontSize: '0.78rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                          {new Date(c.created_at).toLocaleString()}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              onClick={() => handleViewCampaignLogs(c.id)}
                              className="btn btn-secondary"
                              style={{ padding: '5px 10px', fontSize: '0.74rem', gap: 4 }}
                              title="View individual phone delivery logs"
                            >
                              <Eye size={13} />
                              <span>View Logs</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCampaign(c.id)}
                              className="btn btn-secondary"
                              style={{ padding: '5px 8px', color: '#dc2626' }}
                              title="Delete record"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* ─── TAB B: DETAILED MESSAGE DELIVERY LOGS TABLE ─────────────────── */}
        {activeView === 'logs' && (
          <div className="table-responsive">
            <table className="custom-table">
              <thead>
                <tr>
                  <th>Recipient</th>
                  <th>Message Sent</th>
                  <th>Campaign</th>
                  <th>Delivery Status</th>
                  <th>Sent At</th>
                  <th>Details / Error</th>
                </tr>
              </thead>
              <tbody>
                {logsLoading ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: 40, color: '#64748b' }}>
                      <Loader2 size={24} className="wa-spin" style={{ margin: '0 auto 8px', color: 'var(--accent-green)' }} />
                      <div>Loading recipient delivery logs...</div>
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', color: '#94a3b8', padding: 40 }}>
                      <CheckCircle2 size={36} style={{ margin: '0 auto 10px', opacity: 0.5 }} />
                      <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>No individual message logs match your filter</div>
                      <div style={{ fontSize: '0.78rem', marginTop: 4 }}>
                        Try clearing search terms or status filters.
                      </div>
                    </td>
                  </tr>
                ) : (
                  logs.map(log => {
                    const isSuccess = log.message_status === 'sent' || log.message_status === 'delivered' || log.message_status === 'read';
                    return (
                      <tr key={log.id}>
                        <td>
                          <div style={{ fontWeight: 700, fontFamily: 'var(--font-mono)', fontSize: '0.84rem', color: '#0f172a' }}>
                            {log.recipient_phone}
                          </div>
                          {log.recipient_name && (
                            <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{log.recipient_name}</div>
                          )}
                        </td>
                        <td style={{ maxWidth: 260 }}>
                          <div style={{ fontSize: '0.8rem', color: '#1e293b', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                            {log.message_body || (log.template_name ? `[Template: ${log.template_name}]` : '—')}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: '0.82rem' }}>{log.campaign_name}</div>
                          {log.template_name && (
                            <span style={{ fontSize: '0.7rem', color: '#64748b' }}>
                              Template: {log.template_name}
                            </span>
                          )}
                        </td>
                        <td>
                          {isSuccess ? (
                            <span className="badge badge-green" style={{ textTransform: 'uppercase', fontSize: '0.68rem', gap: 4 }}>
                              <CheckCircle2 size={12} />
                              <span>{log.message_status}</span>
                            </span>
                          ) : (
                            <span className="badge badge-red" style={{ textTransform: 'uppercase', fontSize: '0.68rem', gap: 4 }}>
                              <XCircle size={12} />
                              <span>FAILED</span>
                            </span>
                          )}
                        </td>
                        <td style={{ fontSize: '0.78rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                          {new Date(log.sent_at).toLocaleString()}
                        </td>
                        <td style={{ fontSize: '0.76rem' }}>
                          {log.error_message ? (
                            <span style={{ color: '#dc2626', fontWeight: 600 }}>
                              {log.error_message}
                            </span>
                          ) : (
                            <span style={{ color: '#059669', fontWeight: 600 }}>
                              {log.message_status === 'read' ? 'Read by recipient' : log.message_status === 'delivered' ? 'Delivered to device' : 'Dispatched to Meta'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
