import React, { useState, useEffect, useRef, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  Search,
  Send,
  Paperclip,
  Plus,
  Check,
  CheckCheck,
  AlertCircle,
  Clock,
  FileText,
  Smartphone,
  Globe,
  MessageSquare,
  X,
  Loader2,
  Sparkles,
  Download,
  ArrowLeft
} from 'lucide-react';
import api from '../services/api';

interface Conversation {
  id: number;
  phone_number_id: string;
  customer_phone: string;
  customer_name?: string | null;
  last_message_preview?: string;
  last_message_type?: string;
  last_message_at?: string;
  last_customer_message_at?: string | null;
  unread_count: number;
  window_open?: boolean;
}

interface ChatMessage {
  id: number;
  conversation_id: number;
  meta_message_id?: string | null;
  direction: 'inbound' | 'outbound';
  source: 'customer' | 'web_inbox' | 'mobile_app' | 'campaign' | 'history_sync';
  message_type: string;
  body: string;
  media_id?: string | null;
  media_mime?: string | null;
  media_filename?: string | null;
  status: string;
  error_message?: string | null;
  timestamp_ms: number;
}

function getSocketOrigin(): string {
  const base = import.meta.env.VITE_API_BASE_URL;
  if (base && (base.startsWith('http://') || base.startsWith('https://'))) {
    return base.replace(/\/api\/?$/, '');
  }
  return window.location.origin;
}

function formatTime(tsMs: number | string | undefined): string {
  if (!tsMs) return '';
  const d = typeof tsMs === 'number'
    ? new Date(tsMs)
    : new Date(tsMs.includes('Z') || tsMs.includes('+') ? tsMs : tsMs.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

const AuthenticatedMedia: React.FC<{ mediaId: string; mime?: string | null; filename?: string | null; type: string }> = ({
  mediaId,
  mime,
  filename,
  type
}) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (type !== 'image') return;
    let active = true;
    setLoading(true);
    api
      .get(`/chats/media/${mediaId}`, { responseType: 'blob' })
      .then((res) => {
        if (!active) return;
        const url = URL.createObjectURL(res.data);
        setBlobUrl(url);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [mediaId, type]);

  const handleDownload = async () => {
    try {
      const res = await api.get(`/chats/media/${mediaId}`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || `whatsapp-${type}-${mediaId}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      alert('Media expired or unavailable on Meta CDN.');
    }
  };

  if (type === 'image') {
    if (loading) return <div style={{ fontSize: '0.75rem', color: '#64748b', marginBottom: 4 }}>Loading image...</div>;
    if (blobUrl) {
      return (
        <img
          src={blobUrl}
          alt={filename || 'WhatsApp image'}
          style={{ maxWidth: 260, maxHeight: 240, borderRadius: 8, display: 'block', marginBottom: 6, objectFit: 'cover' }}
        />
      );
    }
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '6px 10px',
        borderRadius: 8,
        border: '1px solid #cbd5e1',
        background: '#f8fafc',
        color: '#0f172a',
        fontSize: '0.78rem',
        fontWeight: 600,
        cursor: 'pointer',
        marginBottom: 6
      }}
    >
      <Download size={14} />
      <span>{filename || `Download ${mime || type}`}</span>
    </button>
  );
};

export const LiveInboxView: React.FC = () => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingChats, setLoadingChats] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);

  // Composer state
  const [draftText, setDraftText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  // New chat modal
  const [showNewChat, setShowNewChat] = useState(false);
  const [newPhone, setNewPhone] = useState('');
  const [newName, setNewName] = useState('');

  // Template modal
  const [showTemplates, setShowTemplates] = useState(false);
  const [templates, setTemplates] = useState<any[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const selectedIdRef = useRef<number | null>(null);
  selectedIdRef.current = selectedId;

  const activeConv = conversations.find((c) => c.id === selectedId) || null;

  const fetchConversations = useCallback(async () => {
    try {
      const res = await api.get('/chats');
      setConversations(res.data?.conversations || []);
    } catch (err) {
      console.error('Failed to load conversations', err);
    } finally {
      setLoadingChats(false);
    }
  }, []);

  const selectConversation = async (convId: number) => {
    setSelectedId(convId);
    setSendError(null);
    setLoadingMessages(true);
    try {
      const res = await api.get(`/chats/${convId}/messages`);
      setMessages(res.data?.messages || []);
      if (res.data?.conversation) {
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...res.data.conversation, unread_count: 0 } : c))
        );
      }
      await api.post(`/chats/${convId}/read`).catch(() => {});
    } catch (err) {
      console.error('Failed to load messages', err);
    } finally {
      setLoadingMessages(false);
    }
  };

  // Initial load + Socket.IO real-time listener
  useEffect(() => {
    fetchConversations();

    const token = localStorage.getItem('wa_cloud_token');
    if (!token) return;

    const socket: Socket = io(getSocketOrigin(), {
      auth: { token },
      transports: ['websocket', 'polling']
    });

    socket.on('connect', () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));

    socket.on('chat:message', ({ conversation, message }: { conversation: Conversation; message: ChatMessage }) => {
      if (conversation) {
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === conversation.id);
          const updatedConv =
            selectedIdRef.current === conversation.id ? { ...conversation, unread_count: 0 } : conversation;
          const next = exists
            ? prev.map((c) => (c.id === conversation.id ? updatedConv : c))
            : [updatedConv, ...prev];
          return next.sort((a, b) =>
            String(b.last_message_at || '').localeCompare(String(a.last_message_at || ''))
          );
        });
      }

      if (message && selectedIdRef.current === message.conversation_id) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === message.id)) return prev;
          return [...prev, message];
        });
        api.post(`/chats/${message.conversation_id}/read`).catch(() => {});
      }
    });

    socket.on('chat:status', ({ conversation_id, meta_message_id, status, error_message }) => {
      if (selectedIdRef.current === conversation_id) {
        setMessages((prev) =>
          prev.map((m) =>
            m.meta_message_id === meta_message_id
              ? { ...m, status, error_message: error_message || m.error_message }
              : m
          )
        );
      }
    });

    socket.on('chat:conversation', ({ conversation }) => {
      if (!conversation) return;
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === conversation.id);
        return exists ? prev.map((c) => (c.id === conversation.id ? conversation : c)) : [conversation, ...prev];
      });
    });

    socket.on('chat:history_synced', () => {
      fetchConversations();
    });

    return () => {
      socket.disconnect();
    };
  }, [fetchConversations]);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, selectedId]);

  const handleSendText = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeConv || !draftText.trim() || sending) return;

    setSending(true);
    setSendError(null);
    const textToSend = draftText.trim();
    setDraftText('');

    try {
      const res = await api.post(`/chats/${activeConv.id}/messages`, { text: textToSend });
      const msg = res.data?.message;
      if (msg) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
    } catch (err: any) {
      setDraftText(textToSend);
      setSendError(err.response?.data?.error || err.message || 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeConv) return;

    setSending(true);
    setSendError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      if (draftText.trim()) {
        form.append('caption', draftText.trim());
        setDraftText('');
      }
      const res = await api.post(`/chats/${activeConv.id}/media`, form, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      const msg = res.data?.message;
      if (msg) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
    } catch (err: any) {
      setSendError(err.response?.data?.error || err.message || 'Failed to upload/send media');
    } finally {
      setSending(false);
    }
  };

  const handleStartNewChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPhone.trim()) return;
    try {
      const res = await api.post('/chats/start', { phone: newPhone.trim(), name: newName.trim() || undefined });
      const conv = res.data?.conversation;
      if (conv) {
        setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
        setShowNewChat(false);
        setNewPhone('');
        setNewName('');
        selectConversation(conv.id);
      }
    } catch (err: any) {
      alert(err.response?.data?.error || 'Could not start chat');
    }
  };

  const openTemplatePicker = async () => {
    setShowTemplates(true);
    setLoadingTemplates(true);
    try {
      const res = await api.get('/meta/templates');
      const approved = (res.data?.templates || []).filter((t: any) => t.status === 'APPROVED');
      setTemplates(approved);
    } catch {
      setTemplates([]);
    } finally {
      setLoadingTemplates(false);
    }
  };

  const handleSendTemplate = async (tpl: any) => {
    if (!activeConv) return;
    setSending(true);
    setSendError(null);
    try {
      const bodyComp = tpl.components?.find((c: any) => c.type === 'BODY');
      const res = await api.post(`/chats/${activeConv.id}/template`, {
        template_name: tpl.name,
        language_code: tpl.language || 'en',
        preview_text: bodyComp?.text || `[Template: ${tpl.name}]`
      });
      const msg = res.data?.message;
      if (msg) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
      setShowTemplates(false);
    } catch (err: any) {
      setSendError(err.response?.data?.error || 'Failed to send template');
    } finally {
      setSending(false);
    }
  };

  const filteredConvs = conversations.filter((c) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      String(c.customer_phone || '').toLowerCase().includes(q) ||
      String(c.customer_name || '').toLowerCase().includes(q) ||
      String(c.last_message_preview || '').toLowerCase().includes(q)
    );
  });

  const renderStatusTicks = (status: string) => {
    if (status === 'read') return <CheckCheck size={14} style={{ color: '#0284c7' }} />;
    if (status === 'delivered') return <CheckCheck size={14} style={{ color: '#64748b' }} />;
    if (status === 'failed') return <AlertCircle size={14} style={{ color: '#dc2626' }} />;
    return <Check size={14} style={{ color: '#64748b' }} />;
  };

  return (
    <div
      className={`live-inbox-shell ${activeConv ? 'has-active-chat' : ''}`}
      style={{
        display: 'grid',
        gridTemplateColumns: '330px 1fr',
        height: 'calc(100vh - 210px)',
        minHeight: 540,
        background: '#ffffff',
        borderRadius: 16,
        border: '1px solid #e2e8f0',
        overflow: 'hidden',
        boxShadow: '0 4px 20px rgba(15, 23, 42, 0.05)'
      }}
    >
      {/* LEFT SIDEBAR: CONVERSATIONS */}
      <div className="live-inbox-sidebar" style={{ borderRight: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', background: '#f8fafc', minHeight: 0 }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid #e2e8f0', background: '#ffffff' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontWeight: 800, fontSize: '1rem', color: '#0f172a' }}>Live Inbox</span>
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 12,
                  background: socketConnected ? '#dcfce7' : '#fef3c7',
                  color: socketConnected ? '#15803d' : '#b45309'
                }}
              >
                {socketConnected ? '● Live Sync' : '○ Connecting'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowNewChat(true)}
              title="Start New Chat"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '6px 10px',
                borderRadius: 8,
                border: 'none',
                background: '#059669',
                color: '#ffffff',
                fontSize: '0.76rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              <Plus size={14} />
              <span>New Chat</span>
            </button>
          </div>

          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: 10, top: 10, color: '#94a3b8' }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name or phone..."
              style={{
                width: '100%',
                padding: '8px 10px 8px 32px',
                borderRadius: 10,
                border: '1px solid #cbd5e1',
                fontSize: '0.84rem',
                outline: 'none',
                background: '#f8fafc'
              }}
            />
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto' }}>
          {loadingChats ? (
            <div style={{ padding: 32, textAlign: 'center', color: '#64748b', fontSize: '0.85rem' }}>
              <Loader2 size={22} className="wa-spin" style={{ margin: '0 auto 8px', display: 'block' }} />
              Loading chats...
            </div>
          ) : filteredConvs.length === 0 ? (
            <div style={{ padding: 28, textAlign: 'center', color: '#64748b', fontSize: '0.84rem' }}>
              No chats yet. Incoming WhatsApp messages or Coexistence mobile replies will appear here automatically.
            </div>
          ) : (
            filteredConvs.map((conv) => {
              const isSelected = conv.id === selectedId;
              const title = conv.customer_name || `+${conv.customer_phone}`;
              return (
                <div
                  key={conv.id}
                  onClick={() => selectConversation(conv.id)}
                  style={{
                    padding: '12px 14px',
                    borderBottom: '1px solid #e2e8f0',
                    cursor: 'pointer',
                    background: isSelected ? '#ecfdf5' : '#ffffff',
                    borderLeft: isSelected ? '4px solid #059669' : '4px solid transparent',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10
                  }}
                >
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: '50%',
                      background: isSelected ? '#059669' : '#e2e8f0',
                      color: isSelected ? '#ffffff' : '#334155',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 800,
                      fontSize: '0.9rem',
                      flexShrink: 0
                    }}
                  >
                    {title.slice(0, 2).toUpperCase()}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                      <span
                        style={{
                          fontWeight: 700,
                          fontSize: '0.88rem',
                          color: '#0f172a',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}
                      >
                        {title}
                      </span>
                      <span style={{ fontSize: '0.7rem', color: '#64748b', flexShrink: 0 }}>
                        {formatTime(conv.last_message_at)}
                      </span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span
                        style={{
                          fontSize: '0.78rem',
                          color: '#64748b',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}
                      >
                        {conv.last_message_preview || 'No messages yet'}
                      </span>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                        <span
                          title={conv.window_open ? '24h Window Open' : '24h Window Closed (Template Only)'}
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            background: conv.window_open ? '#10b981' : '#f59e0b'
                          }}
                        />
                        {conv.unread_count > 0 && (
                          <span
                            style={{
                              minWidth: 18,
                              height: 18,
                              borderRadius: 9,
                              background: '#059669',
                              color: '#ffffff',
                              fontSize: '0.68rem',
                              fontWeight: 800,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              padding: '0 5px'
                            }}
                          >
                            {conv.unread_count}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* RIGHT PANE: ACTIVE CHAT */}
      {!activeConv ? (
        <div
          className="live-inbox-chat"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#f1f5f9',
            color: '#64748b',
            padding: 32,
            textAlign: 'center'
          }}
        >
          <MessageSquare size={48} style={{ color: '#059669', opacity: 0.7, marginBottom: 12 }} />
          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>
            WhatsApp Web Live Inbox (Coexistence Ready)
          </div>
          <div style={{ fontSize: '0.86rem', maxWidth: 440, lineHeight: 1.5 }}>
            Select a conversation from the left or click <strong>New Chat</strong>. Messages sent from both this
            website and your WhatsApp Business Mobile App stay synced in real time.
          </div>
        </div>
      ) : (
        <div className="live-inbox-chat" style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#efeae2', minHeight: 0 }}>
          {/* Chat Header */}
          <div
            style={{
              padding: '12px 16px',
              background: '#ffffff',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                className="live-inbox-back-btn"
                onClick={() => setSelectedId(null)}
                style={{
                  display: 'none',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  background: '#f8fafc',
                  color: '#0f172a',
                  cursor: 'pointer'
                }}
                title="Back to chats"
              >
                <ArrowLeft size={16} />
              </button>
              <div>
                <div style={{ fontWeight: 800, fontSize: '0.96rem', color: '#0f172a' }}>
                  {activeConv.customer_name || `+${activeConv.customer_phone}`}
                </div>
                <div style={{ fontSize: '0.76rem', color: '#64748b' }}>+{activeConv.customer_phone}</div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '4px 10px',
                  borderRadius: 12,
                  fontSize: '0.73rem',
                  fontWeight: 700,
                  background: activeConv.window_open ? '#dcfce7' : '#fef3c7',
                  color: activeConv.window_open ? '#15803d' : '#b45309'
                }}
              >
                <Clock size={13} />
                {activeConv.window_open ? '24h Free-Chat Open' : '24h Closed (Template Only)'}
              </span>

              <button
                type="button"
                onClick={openTemplatePicker}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#0f172a',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                <Sparkles size={14} style={{ color: '#059669' }} />
                <span>Send Template</span>
              </button>
            </div>
          </div>

          {/* Messages Timeline */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            {loadingMessages ? (
              <div style={{ textAlign: 'center', color: '#64748b', marginTop: 40 }}>
                <Loader2 size={24} className="wa-spin" />
              </div>
            ) : messages.length === 0 ? (
              <div style={{ textAlign: 'center', color: '#64748b', fontSize: '0.84rem', marginTop: 40 }}>
                No messages yet. Send a message or Meta Template below to start chatting.
              </div>
            ) : (
              messages.map((msg) => {
                const isOutbound = msg.direction === 'outbound';
                return (
                  <div
                    key={msg.id}
                    style={{
                      alignSelf: isOutbound ? 'flex-end' : 'flex-start',
                      maxWidth: '72%',
                      background: isOutbound ? '#d9fdd3' : '#ffffff',
                      color: '#0f172a',
                      padding: '8px 12px',
                      borderRadius: 12,
                      borderTopRightRadius: isOutbound ? 2 : 12,
                      borderTopLeftRadius: isOutbound ? 12 : 2,
                      boxShadow: '0 1px 2px rgba(15, 23, 42, 0.08)'
                    }}
                  >
                    {msg.media_id && (
                      <AuthenticatedMedia
                        mediaId={msg.media_id}
                        mime={msg.media_mime}
                        filename={msg.media_filename}
                        type={msg.message_type}
                      />
                    )}

                    <div style={{ fontSize: '0.88rem', whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.45 }}>
                      {msg.body}
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'flex-end',
                        gap: 6,
                        marginTop: 4,
                        fontSize: '0.68rem',
                        color: '#64748b'
                      }}
                    >
                      {msg.source === 'mobile_app' && (
                        <span
                          title="Sent from Mobile WhatsApp Business App (Coexistence)"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: '#0369a1', fontWeight: 700 }}
                        >
                          <Smartphone size={11} /> App
                        </span>
                      )}
                      {msg.source === 'web_inbox' && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: '#059669' }}>
                          <Globe size={11} /> Web
                        </span>
                      )}
                      {msg.source === 'history_sync' && <span>History</span>}
                      <span>{formatTime(msg.timestamp_ms)}</span>
                      {isOutbound && (
                        <span title={msg.error_message || msg.status}>{renderStatusTicks(msg.status)}</span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Error Banner */}
          {sendError && (
            <div
              style={{
                padding: '8px 16px',
                background: '#fef2f2',
                color: '#b91c1c',
                fontSize: '0.8rem',
                borderTop: '1px solid #fecaca',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}
            >
              <span>{sendError}</span>
              <button type="button" onClick={() => setSendError(null)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                <X size={14} />
              </button>
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={handleSendText}
            style={{
              padding: '10px 14px',
              background: '#f0f2f5',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              gap: 10
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx"
              style={{ display: 'none' }}
              onChange={handleFileSelected}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={sending}
              title="Attach Image, Video or PDF"
              style={{
                width: 38,
                height: 38,
                borderRadius: '50%',
                border: 'none',
                background: '#ffffff',
                color: '#475569',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer'
              }}
            >
              <Paperclip size={18} />
            </button>

            <input
              type="text"
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder={
                activeConv.window_open
                  ? 'Type a WhatsApp message...'
                  : '24h window closed — use Send Template or wait for customer reply'
              }
              disabled={sending}
              style={{
                flex: 1,
                padding: '10px 14px',
                borderRadius: 20,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                fontSize: '0.88rem',
                outline: 'none'
              }}
            />

            <button
              type="submit"
              disabled={sending || !draftText.trim()}
              style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                border: 'none',
                background: sending || !draftText.trim() ? '#94a3b8' : '#059669',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: sending || !draftText.trim() ? 'not-allowed' : 'pointer'
              }}
            >
              {sending ? <Loader2 size={18} className="wa-spin" /> : <Send size={18} />}
            </button>
          </form>
        </div>
      )}

      {/* NEW CHAT MODAL */}
      {showNewChat && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000
          }}
        >
          <form
            onSubmit={handleStartNewChat}
            style={{
              width: 'min(380px, 92vw)',
              background: '#ffffff',
              borderRadius: 14,
              padding: 20,
              boxShadow: '0 20px 40px rgba(0,0,0,0.2)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <strong style={{ fontSize: '1rem' }}>Start New WhatsApp Chat</strong>
              <button type="button" onClick={() => setShowNewChat(false)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                type="text"
                placeholder="Phone number (e.g. 919876543210)"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                required
                style={{ padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
              />
              <input
                type="text"
                placeholder="Customer name (optional)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                style={{ padding: '9px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
              />
              <button
                type="submit"
                style={{
                  padding: '10px',
                  borderRadius: 8,
                  border: 'none',
                  background: '#059669',
                  color: '#ffffff',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                Open Chat
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TEMPLATE PICKER MODAL */}
      {showTemplates && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000
          }}
        >
          <div
            style={{
              width: 'min(460px, 92vw)',
              maxHeight: '75vh',
              background: '#ffffff',
              borderRadius: 14,
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 20px 40px rgba(0,0,0,0.2)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <strong style={{ fontSize: '1rem' }}>Send Approved Meta Template</strong>
              <button type="button" onClick={() => setShowTemplates(false)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {loadingTemplates ? (
                <div style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>Loading approved templates...</div>
              ) : templates.length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: '#64748b', fontSize: '0.85rem' }}>
                  No APPROVED templates found in your Meta account.
                </div>
              ) : (
                templates.map((tpl) => {
                  const bodyComp = tpl.components?.find((c: any) => c.type === 'BODY');
                  return (
                    <div
                      key={`${tpl.name}-${tpl.language}`}
                      onClick={() => handleSendTemplate(tpl)}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        border: '1px solid #e2e8f0',
                        cursor: 'pointer',
                        background: '#f8fafc'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.86rem', color: '#0f172a' }}>
                        <FileText size={14} style={{ color: '#059669' }} />
                        <span>{tpl.name}</span>
                        <span style={{ fontSize: '0.72rem', color: '#64748b' }}>({tpl.language})</span>
                      </div>
                      {bodyComp?.text && (
                        <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: 4 }}>{bodyComp.text}</div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
