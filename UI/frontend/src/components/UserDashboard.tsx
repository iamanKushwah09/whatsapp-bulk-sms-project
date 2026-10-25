import React, { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import {
  Send, QrCode, RefreshCw, MessageSquare, Image, Video, FileText,
  LogOut, Wifi, WifiOff, Loader2, CheckCircle2, XCircle, Upload,
  Zap, Clock, Hash, Trash2, ChevronDown, Lock, Users, FolderPlus,
  Sparkles, Check, Play, AlertCircle, History, FileSpreadsheet,
  FileCode, Layers, Info, Paperclip, Phone, Calendar, Hourglass, Shield, LayoutTemplate, Share2
} from 'lucide-react';
import * as waApi from '../services/whatsappApi';
import type { UserSession } from '../services/whatsappApi';
import { LicenseBlockedView } from './LicenseBlockedView';
import { ContactManagerModal } from './ContactManagerModal';

const VENDOR_URL = (import.meta.env.VITE_VENDOR_URL || import.meta.env.VITE_API_URL || 'http://localhost:5001').replace(/\/+$/, '');

type MainTab = 'template' | 'text' | 'photo' | 'video' | 'document' | 'history';
type AudienceType = 'single' | 'group' | 'csv' | 'paste';

export const UserDashboard: React.FC = () => {
  // Authentication states
  const [token, setToken] = useState<string>(localStorage.getItem('vendor_user_token') || '');
  const [userId] = useState<string>(localStorage.getItem('vendor_user_id') || '');
  const [mustReset, setMustReset] = useState(false);
  const [newPassword, setNewPassword] = useState('');

  // License Blocked State
  const [blockedLicense, setBlockedLicense] = useState<{
    isBlocked: boolean;
    status: string;
    message: string;
  } | null>(null);

  // Dashboard states
  const [usage, setUsage] = useState<any>(null);
  const [session, setSession] = useState<UserSession | null>(null);
  const [allowedModes, setAllowedModes] = useState<string[]>([]);
  const [messageLogs, setMessageLogs] = useState<any[]>([]);
  const [campaignLogs, setCampaignLogs] = useState<any[]>([]);
  const [selectedMode, setSelectedMode] = useState<string>('mode1');
  const [isSwitchingMode, setIsSwitchingMode] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // ─── Contact Management States ──────────────────────────────────────
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);
  const [savedGroups, setSavedGroups] = useState<any[]>([]);
  const [totalSavedContacts, setTotalSavedContacts] = useState(0);

  // ─── Unified Campaign States ────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<MainTab>('text');
  const [audienceType, setAudienceType] = useState<AudienceType>('single');
  const [selectedGroupId, setSelectedGroupId] = useState<number | ''>('');
  const [singleRecipient, setSingleRecipient] = useState('');
  const [pastedNumbers, setPastedNumbers] = useState('');
  const [uploadedCsvItems, setUploadedCsvItems] = useState<Array<{ phone: string; name?: string }>>([]);
  const [uploadedCsvFileName, setUploadedCsvFileName] = useState('');

  // Message / Media Content
  const [campaignName, setCampaignName] = useState('');
  const [messageBody, setMessageBody] = useState('Hello {{name}}! This is an important update from our platform.');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaSource, setMediaSource] = useState<'file' | 'url'>('file');
  const [docFilename, setDocFilename] = useState('document.pdf');
  const [throttleDelay, setThrottleDelay] = useState(5000); // 5 seconds standard default

  // Credit History Modal State
  const [isCreditHistoryModalOpen, setIsCreditHistoryModalOpen] = useState(false);
  const [creditHistoryList, setCreditHistoryList] = useState<any[]>([]);
  const [creditHistoryLoading, setCreditHistoryLoading] = useState(false);

  // Active Dispatching / Live Progress State
  const [isDispatching, setIsDispatching] = useState(false);
  const [liveProgress, setLiveProgress] = useState<{
    active: boolean;
    total: number;
    sent: number;
    failed: number;
    currentPhone?: string;
  } | null>(null);

  // QR / Session start state
  const [isStartingSession, setIsStartingSession] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // ─── Mode 3: Official Meta WhatsApp Business Cloud API States ──────
  const [metaConfig, setMetaConfig] = useState<waApi.MetaBusinessConfigData | null>(null);
  const [metaPhoneIdInput, setMetaPhoneIdInput] = useState('');
  const [metaTokenInput, setMetaTokenInput] = useState('');
  const [metaWabaInput, setMetaWabaInput] = useState('');
  const [metaSenderInput, setMetaSenderInput] = useState('');
  const [isSavingMeta, setIsSavingMeta] = useState(false);
  const [metaSaveError, setMetaSaveError] = useState('');
  const [metaSaveSuccess, setMetaSaveSuccess] = useState('');
  const [showMetaGuide, setShowMetaGuide] = useState(false);

  // Mode 3: Template & MM API States
  const [mode3Templates, setMode3Templates] = useState<any[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [selectedTemplateName, setSelectedTemplateName] = useState<string>('');
  const [selectedTemplate, setSelectedTemplate] = useState<any | null>(null);
  const [templateVariableValues, setTemplateVariableValues] = useState<Record<string, string>>({});
  const [templateHeaderMediaUrl, setTemplateHeaderMediaUrl] = useState('');
  const [templateHeaderFile, setTemplateHeaderFile] = useState<File | null>(null);
  const [isMarketingMessagesApi, setIsMarketingMessagesApi] = useState(true);
  const [messageActivitySharing, setMessageActivitySharing] = useState(true);
  const [eligibilityData, setEligibilityData] = useState<any>(null);

  // File input refs
  const csvFileRef = useRef<HTMLInputElement>(null);
  const mediaFileRef = useRef<HTMLInputElement>(null);

  // ─── Toast helper ──────────────────────────────────────────────────
  const showToast = useCallback((msg: string, type: 'success' | 'error') => {
    setToast({ message: msg, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  // Helper to convert File to base64
  const getFileBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = error => reject(error);
    });
  };

  const fetchMetaConfig = useCallback(async () => {
    try {
      const res = await waApi.getMetaBusinessConfig();
      if (res?.config) {
        setMetaConfig(res.config);
        if (res.config.phone_number_id) setMetaPhoneIdInput(res.config.phone_number_id);
        if (res.config.waba_id) setMetaWabaInput(res.config.waba_id);
        if (res.config.sender_number) setMetaSenderInput(res.config.sender_number);
      } else {
        setMetaConfig(null);
      }
    } catch (e) {}
  }, []);

  const fetchMode3TemplatesAndEligibility = useCallback(async () => {
    setLoadingTemplates(true);
    try {
      const [tmplRes, eligRes] = await Promise.allSettled([
        waApi.getMode3Templates(),
        waApi.getMode3Eligibility()
      ]);

      if (tmplRes.status === 'fulfilled' && Array.isArray(tmplRes.value.templates)) {
        // Filter approved templates or all templates
        const tmpls = tmplRes.value.templates;
        setMode3Templates(tmpls);
        setSelectedTemplateName(prevName => {
          if (prevName && tmpls.some((x: any) => x.name === prevName)) {
            // Keep existing selection intact
            return prevName;
          }
          const defaultTmpl = tmpls[0] || null;
          setSelectedTemplate(defaultTmpl);
          return defaultTmpl ? defaultTmpl.name : '';
        });
      }

      if (eligRes.status === 'fulfilled') {
        setEligibilityData(eligRes.value);
      }
    } catch (err: any) {
      console.warn('Mode 3 templates fetch notice:', err.message);
    } finally {
      setLoadingTemplates(false);
    }
  }, [selectedTemplateName]);

  // ─── Fetch Usage, Logs & Groups ─────────────────────────────────────
  const fetchUserStatus = useCallback(async (modeToUse?: string) => {
    if (!token) return;
    const currentActiveMode = modeToUse || selectedMode;
    try {
      const data = await waApi.getUserUsage(currentActiveMode);
      setUsage(data.usage);
      setMessageLogs(data.message_logs || []);
      setAllowedModes(data.allowed_modes || ['mode1', 'mode2', 'mode3']);
      setBlockedLicense(null);

      if (currentActiveMode === 'mode3') {
        await fetchMetaConfig();
      }

      const qrRes = await waApi.getSessionQr(currentActiveMode);
      const incoming: UserSession | null = qrRes?.session || data.current_session || null;
      if (incoming) {
        setSession(prev => {
          // If starting session or recently pending, don't revert to disconnected without giving the engine time to respond
          if ((isStartingSession || (prev?.status === 'qr_pending' && !prev?.qr_code)) && incoming.status === 'disconnected') {
            return prev;
          }
          if (incoming.status === 'qr_pending' && !incoming.qr_code && prev?.qr_code && prev?.mode === currentActiveMode) {
            return { ...incoming, qr_code: prev.qr_code };
          }
          return incoming;
        });
      }
    } catch (err: any) {
      if (
        err.response?.status === 403 &&
        (err.response?.data?.blocked || err.response?.data?.license_status || err.response?.data?.error?.toLowerCase().includes('license'))
      ) {
        setBlockedLicense({
          isBlocked: true,
          status: err.response?.data?.license_status || 'revoked',
          message: err.response?.data?.error || 'Organization license is currently suspended or revoked.'
        });
      } else if (err.response?.status === 401) {
        localStorage.removeItem('vendor_user_token');
        window.location.reload();
      } else if (err.response?.status === 403) {
        setError(err.response?.data?.error || 'Access Denied');
      }
    }
  }, [token, selectedMode, fetchMetaConfig]);

  const fetchContactGroups = useCallback(async () => {
    if (!token) return;
    try {
      const res = await axios.get(`${VENDOR_URL}/user/contacts/groups`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const grps = res.data.groups || [];
      setSavedGroups(grps);
      const total = grps.reduce((acc: number, g: any) => acc + (g.contact_count || 0), 0);
      setTotalSavedContacts(total);
    } catch (err: any) {
      console.warn('Failed to load contact groups:', err.message);
    }
  }, [token]);

  const fetchCampaignHistory = useCallback(async () => {
    if (!token) return;
    try {
      const res = await axios.get(`${VENDOR_URL}/user/campaigns`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setCampaignLogs(res.data.campaigns || []);
    } catch (err: any) {
      console.warn('Failed to load campaign history:', err.message);
    }
  }, [token]);

  useEffect(() => {
    if (token) {
      fetchUserStatus(selectedMode);
      fetchContactGroups();
      fetchCampaignHistory();

      if (selectedMode === 'mode3') {
        fetchMode3TemplatesAndEligibility();
      }

      const interval = setInterval(() => fetchUserStatus(selectedMode), 5000);
      return () => clearInterval(interval);
    }
  }, [token, selectedMode, fetchUserStatus, fetchContactGroups, fetchCampaignHistory, fetchMode3TemplatesAndEligibility]);

  // ─── Active Fast-Polling while QR is Pending Generation ─────────────
  useEffect(() => {
    if (!token || !session) return;
    if (session.mode === selectedMode && session.status === 'qr_pending' && !session.qr_code) {
      const qrTimer = setInterval(async () => {
        try {
          const res = await waApi.getSessionQr(selectedMode);
          if (res && res.session) {
            const sess = res.session;
            setSession(prev => {
              if (sess.qr_code || sess.status === 'connected') {
                return sess;
              }
              return prev;
            });
          }
        } catch (e) {}
      }, 2500);
      return () => clearInterval(qrTimer);
    }
  }, [token, session?.status, session?.qr_code, session?.mode, selectedMode]);

  // ─── Audience CSV Upload Parser ─────────────────────────────────────
  const handleAudienceCsvChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadedCsvFileName(file.name);
    const reader = new FileReader();

    reader.onload = (evt) => {
      const text = evt.target?.result as string;
      if (!text) return;

      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const items: Array<{ phone: string; name?: string }> = [];

      const firstLine = lines[0].toLowerCase();
      const hasHeader = firstLine.includes('phone') || firstLine.includes('mobile') || firstLine.includes('name');
      const startIdx = hasHeader ? 1 : 0;
      const headers = hasHeader
        ? lines[0].split(/[,;\t]/).map(h => h.trim().replace(/^["']|["']$/g, '').toLowerCase())
        : [];

      for (let i = startIdx; i < lines.length; i++) {
        const parts = lines[i].split(/[,;\t]/).map(p => p.trim().replace(/^["']|["']$/g, ''));
        if (parts.length === 0) continue;

        let phone = '';
        let name = '';

        if (parts.length === 1) {
          phone = parts[0];
          name = parts[0];
        } else if (parts.length >= 2) {
          if (/\d{7,}/.test(parts[0])) {
            phone = parts[0];
            name = parts[1];
          } else {
            name = parts[0];
            phone = parts[1];
          }
        }

        const variables: Record<string, string> = {};
        if (headers.length > 0) {
          headers.forEach((h, colIdx) => {
            if (parts[colIdx] !== undefined) {
              variables[h] = parts[colIdx];
            }
          });
        }
        // Capture positional columns: 1, 2, 3...
        parts.forEach((p, pIdx) => {
          variables[String(pIdx + 1)] = p;
        });

        const cleanDigits = phone.replace(/[^\d+]/g, '');
        if (cleanDigits.length >= 7) {
          items.push({ phone: cleanDigits, name: name || cleanDigits, variables } as any);
        }
      }

      setUploadedCsvItems(items);
      showToast(`Loaded ${items.length} valid recipient(s) with variable fields from CSV`, 'success');
    };

    reader.readAsText(file);
  };

  // ─── Resolve Target Recipient List Count for UI ─────────────────────
  const getEstimatedRecipientCount = (): number => {
    if (audienceType === 'single') return singleRecipient.trim() ? 1 : 0;
    if (audienceType === 'group') {
      const grp = savedGroups.find(g => g.id === Number(selectedGroupId));
      return grp?.contact_count || 0;
    }
    if (audienceType === 'csv') return uploadedCsvItems.length;
    if (audienceType === 'paste') {
      return pastedNumbers.split(/\r?\n|,/).map(n => n.trim().replace(/[^\d]/g, '')).filter(n => n.length >= 7).length;
    }
    return 0;
  };

  const openCreditHistoryModal = async () => {
    setIsCreditHistoryModalOpen(true);
    setCreditHistoryLoading(true);
    try {
      const res = await waApi.getUserQuotaHistory();
      setCreditHistoryList(res.history || []);
    } catch (e) {
      setCreditHistoryList([]);
    } finally {
      setCreditHistoryLoading(false);
    }
  };

  // ─── Launch Campaign Dispatch ───────────────────────────────────────
  const handleLaunchCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');

    if (selectedMode === 'mode3') {
      if (!metaConfig || metaConfig.status !== 'connected') {
        setError('Official WhatsApp Business Account is not connected. Please enter and verify your Phone Number ID and Access Token.');
        return;
      }
    } else {
      if (!session || session.status !== 'connected') {
        setError('WhatsApp session is not connected. Please scan the QR code first.');
        return;
      }
    }

    const recipientCount = getEstimatedRecipientCount();
    if (recipientCount === 0) {
      setError('Please select or specify at least one valid recipient');
      return;
    }

    const remainingQuota = (usage?.sms_quota_allocated || 0) - (usage?.sms_quota_used || 0);
    if (recipientCount > remainingQuota) {
      setError(`Insufficient SMS Quota! This campaign requires ${recipientCount} SMS, but you only have ${remainingQuota} remaining. Please ask your Admin to recharge.`);
      return;
    }

    setIsDispatching(true);
    setLiveProgress({
      active: true,
      total: recipientCount,
      sent: 0,
      failed: 0
    });

    try {
      // 1. Prepare Media Payload if photo/video/document/template header
      let mediaPayload: string | undefined = undefined;
      let mediaFilename: string | undefined = undefined;

      if (activeTab === 'template' && selectedMode === 'mode3') {
        if (templateHeaderFile) {
          mediaPayload = await getFileBase64(templateHeaderFile);
          mediaFilename = templateHeaderFile.name;
        } else if (templateHeaderMediaUrl.trim()) {
          mediaPayload = templateHeaderMediaUrl.trim();
          mediaFilename = docFilename || 'file';
        }
      } else if (activeTab === 'photo' || activeTab === 'video' || activeTab === 'document') {
        if (mediaSource === 'file') {
          if (!mediaFile) {
            setIsDispatching(false);
            setLiveProgress(null);
            setError(`Please select a ${activeTab} file to upload.`);
            return;
          }
          mediaPayload = await getFileBase64(mediaFile);
          mediaFilename = mediaFile.name;
        } else {
          if (!mediaUrl.trim()) {
            setIsDispatching(false);
            setLiveProgress(null);
            setError(`Please enter a valid URL for the ${activeTab}.`);
            return;
          }
          mediaPayload = mediaUrl.trim();
          mediaFilename = docFilename || 'file';
        }
      }

      // 2. Prepare Payload for Dispatcher
      const payload: any = {
        campaign_name: campaignName.trim() || `${(selectedMode === 'mode3' && activeTab === 'template' ? selectedTemplateName : activeTab).toUpperCase()} Campaign (${new Date().toLocaleTimeString()})`,
        message_type: activeTab === 'history' ? 'text' : activeTab,
        target_source: audienceType === 'group' ? 'group' : 'direct',
        default_caption: messageBody,
        media_payload: mediaPayload,
        media_filename: mediaFilename,
        delay_ms: selectedMode === 'mode3' ? 200 : throttleDelay,
        mode: selectedMode,
        template_name: selectedMode === 'mode3' && activeTab === 'template' ? selectedTemplateName : undefined,
        template_language: selectedTemplate?.language || 'en',
        template_components: selectedTemplate?.components,
        template_variable_mapping: templateVariableValues,
        is_marketing_messages_api: (selectedTemplate?.category || '').toUpperCase() === 'MARKETING' && isMarketingMessagesApi,
        message_activity_sharing: messageActivitySharing
      };

      if (audienceType === 'group') {
        payload.group_id = Number(selectedGroupId);
      } else if (audienceType === 'single') {
        payload.recipients = [{ to: singleRecipient.trim(), name: 'Customer' }];
      } else if (audienceType === 'csv') {
        payload.recipients = uploadedCsvItems.map(c => ({ to: c.phone, name: c.name, variables: (c as any).variables }));
      } else if (audienceType === 'paste') {
        const numbers = pastedNumbers.split(/\r?\n|,/).map(n => n.trim().replace(/[^\d]/g, '')).filter(n => n.length >= 7);
        payload.recipients = numbers.map(num => ({ to: num, name: num }));
      }

      const res = await axios.post(`${VENDOR_URL}/user/campaigns/dispatch`, payload, {
        headers: { Authorization: `Bearer ${token}` }
      });

      const sum = res.data?.summary;
      setLiveProgress({
        active: false,
        total: sum?.total || recipientCount,
        sent: sum?.sent || 0,
        failed: sum?.failed || 0
      });

      setMessage(`🎉 Campaign Completed! ${sum?.sent || 0} message(s) sent successfully.`);
      showToast(`Campaign Completed! ${sum?.sent || 0} sent.`, 'success');

      // Refresh data
      fetchUserStatus(selectedMode);
      fetchCampaignHistory();
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to dispatch campaign');
      showToast('Campaign failed to execute', 'error');
    } finally {
      setIsDispatching(false);
    }
  };

  // ─── Mode & Session Controllers ─────────────────────────────────────
  const handleStartSession = async (modeKey: string) => {
    setIsStartingSession(true);
    setError('');
    // Immediately set session to qr_pending so UI displays the initializing spinner without flicker
    setSession({
      id: 0,
      mode: (modeKey as 'mode1' | 'mode2' | 'mode3') || 'mode1',
      status: 'qr_pending',
      qr_code: null,
      phone_number: '+1234567890',
      failure_count: 0
    });

    try {
      const res: any = await waApi.startSession(modeKey);
      if (res?.session) {
        setSession(res.session);
      }
    } catch (err: any) {
      setError(err.response?.data?.error || `Failed to start session on Engine ${modeKey.toUpperCase()}`);
    } finally {
      setIsStartingSession(false);
    }
  };

  const handleSwitchMode = async (newMode: string) => {
    if (newMode === selectedMode || isSwitchingMode) return;
    setIsSwitchingMode(true);
    setError('');
    setSelectedMode(newMode);

    try {
      const res = await waApi.switchSessionMode(newMode);
      if (res?.session) {
        setSession(res.session);
      }
    } catch (err: any) {
      console.warn('[UserDashboard] Switch mode notice:', err.message);
    } finally {
      setIsSwitchingMode(false);
      if (newMode === 'mode3') {
        setActiveTab('template');
      } else if (activeTab === 'template') {
        setActiveTab('text');
      }
      fetchUserStatus(newMode);
    }
  };

  const handleLogoutSession = async () => {
    if (!window.confirm('Disconnect WhatsApp session?')) return;
    try {
      if (selectedMode === 'mode3') {
        await waApi.disconnectMetaBusinessConfig();
        setMetaConfig(null);
      } else {
        await waApi.logoutSession(selectedMode);
      }
      setSession(null);
      fetchUserStatus(selectedMode);
      showToast('WhatsApp session disconnected', 'success');
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to logout session');
    }
  };

  const handleSaveMetaConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!metaPhoneIdInput.trim() || !metaTokenInput.trim()) {
      setMetaSaveError('Phone Number ID and Permanent Access Token are required');
      return;
    }

    setIsSavingMeta(true);
    setMetaSaveError('');
    setMetaSaveSuccess('');

    try {
      const res = await waApi.saveMetaBusinessConfig({
        waba_id: metaWabaInput.trim() || undefined,
        phone_number_id: metaPhoneIdInput.trim(),
        access_token: metaTokenInput.trim(),
        sender_number: metaSenderInput.trim() || undefined
      });

      setMetaSaveSuccess(res.message || 'Official WhatsApp Business Account successfully connected!');
      setMetaConfig(res.config);
      showToast('Official WhatsApp Business Account Connected & Verified!', 'success');
      fetchUserStatus('mode3');
    } catch (err: any) {
      setMetaSaveError(err.response?.data?.error || 'Failed to connect Meta Business account. Please verify credentials.');
    } finally {
      setIsSavingMeta(false);
    }
  };

  const handleDisconnectMeta = async () => {
    if (!window.confirm('Disconnect Official WhatsApp Business Account?')) return;
    try {
      await waApi.disconnectMetaBusinessConfig();
      setMetaConfig(null);
      setMetaTokenInput('');
      showToast('Official WhatsApp Business Account disconnected', 'success');
      fetchUserStatus('mode3');
    } catch (err: any) {
      showToast(err.response?.data?.error || 'Failed to disconnect', 'error');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    try {
      await waApi.resetUserPassword(newPassword);
      setMustReset(false);
      setNewPassword('');
      showToast('Password updated successfully', 'success');
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to update password');
    }
  };

  if (blockedLicense?.isBlocked) {
    return (
      <LicenseBlockedView
        licenseStatus={blockedLicense.status}
        errorMessage={blockedLicense.message}
        role="user"
        onLogout={() => {
          localStorage.removeItem('vendor_user_token');
          window.location.reload();
        }}
      />
    );
  }

  if (mustReset) {
    return (
      <div className="card" style={{ maxWidth: 420, margin: '4rem auto' }}>
        <div className="card-title" style={{ justifyContent: 'center', gap: 10 }}>
          <Lock style={{ color: 'var(--accent-amber)' }} /> Password Reset Required
        </div>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: 16 }}>
          First-login security enforcement: Please set a new password before proceeding.
        </p>
        {error && <div style={{ color: 'var(--accent-red)', marginBottom: 12 }}>{error}</div>}
        <form onSubmit={handleResetPassword}>
          <div className="form-group">
            <label>New Password</label>
            <input className="form-control" type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} required />
          </div>
          <button className="btn" style={{ width: '100%' }} type="submit">Update Password</button>
        </form>
      </div>
    );
  }

  const isConnected = selectedMode === 'mode3' ? metaConfig?.status === 'connected' : (session?.mode === selectedMode && session?.status === 'connected');
  const remainingQuota = Math.max(0, (usage?.sms_quota_allocated || 0) - (usage?.sms_quota_used || 0));
  const estimatedCount = getEstimatedRecipientCount();

  return (
    <div>
      {/* Toast Notification */}
      {toast && (
        <div className={`wa-toast wa-toast-${toast.type}`}>
          {toast.type === 'success' ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
          <span>{toast.message}</span>
        </div>
      )}

      {/* ─── TOP WORKSTATION HEADER ─── */}
      <div className="workstation-header">
        <div>
          <h2 className="workstation-title">
            <MessageSquare style={{ color: 'var(--accent-green)', flexShrink: 0 }} size={24} /> 
            <span>User Messaging Workstation</span>
          </h2>
          <p className="workstation-sub">
            Multi-engine bulk messaging hub with address book lists, CSV imports, and media dispatches.
          </p>
        </div>

        <div className="workstation-header-actions">
          {/* Contact Book Launcher */}
          <button
            className="btn btn-contact-book"
            onClick={() => setIsContactModalOpen(true)}
          >
            <Users size={16} /> Contact Book ({totalSavedContacts})
          </button>

          {isConnected && (
            <button className="btn btn-danger" onClick={handleLogoutSession} style={{ padding: '8px 12px', fontSize: '0.8rem' }}>
              <LogOut size={14} /> Disconnect
            </button>
          )}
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

      {/* Plan Expired Blocking Banner */}
      {usage?.is_expired && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'linear-gradient(135deg, rgba(239,68,68,0.15) 0%, rgba(220,38,38,0.08) 100%)',
          border: '2px solid var(--accent-red)',
          borderRadius: 14,
          padding: '16px 20px',
          marginBottom: 20,
          color: '#991b1b'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Hourglass size={24} style={{ color: 'var(--accent-red)', flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 800, fontSize: '1rem', color: '#991b1b' }}>
                Your SMS Plan Validity Has Expired!
              </div>
              <div style={{ fontSize: '0.84rem', color: '#7f1d1d', marginTop: 2 }}>
                Plan expired on {usage?.expires_at ? new Date(usage.expires_at).toLocaleDateString() : 'N/A'}. Message dispatching is paused. Please contact your Reseller Administrator to recharge/extend validity.
              </div>
            </div>
          </div>
          <button
            className="btn btn-secondary"
            onClick={openCreditHistoryModal}
            style={{ fontSize: '0.82rem', padding: '8px 14px', flexShrink: 0 }}
          >
            <History size={14} /> View History
          </button>
        </div>
      )}

      {/* ─── QUOTA & VALIDITY STATS ROW (4-COLUMNS) ─── */}
      <div className="stats-grid-row">
        <div className="stat-box" style={{ position: 'relative' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="stat-label">ALLOCATED SMS QUOTA</div>
            <button
              onClick={openCreditHistoryModal}
              style={{
                background: 'rgba(37,99,235,0.08)',
                border: '1px solid rgba(37,99,235,0.2)',
                color: 'var(--accent-blue)',
                borderRadius: 6,
                padding: '2px 7px',
                fontSize: '0.72rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 4
              }}
              title="View History of SMS Allocated by Admin"
            >
              <History size={11} /> History
            </button>
          </div>
          <div className="stat-value">{usage?.sms_quota_allocated?.toLocaleString() || 0}</div>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Assigned by Reseller Admin</span>
        </div>

        <div className="stat-box">
          <div className="stat-label">SMS SENT (USED)</div>
          <div className="stat-value" style={{ color: 'var(--accent-blue)' }}>{usage?.sms_quota_used?.toLocaleString() || 0}</div>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Total messages dispatched</span>
        </div>

        <div className="stat-box">
          <div className="stat-label">QUOTA REMAINING</div>
          <div className="stat-value" style={{ color: remainingQuota > 0 && !usage?.is_expired ? 'var(--accent-green)' : 'var(--accent-red)' }}>
            {remainingQuota.toLocaleString()}
          </div>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            {usage?.is_expired ? 'Locked (Plan Expired)' : 'Available to dispatch'}
          </span>
        </div>

        <div className="stat-box">
          <div className="stat-label">PLAN VALIDITY & EXPIRY</div>
          <div className="stat-value" style={{ fontSize: '1.25rem', color: usage?.is_expired ? 'var(--accent-red)' : 'var(--accent-blue)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Calendar size={18} />
            {usage?.validity_days ? `${usage.validity_days} Days` : '30 Days'}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              Exp: {usage?.expires_at ? new Date(usage.expires_at).toLocaleDateString() : 'N/A'}
            </span>
            {usage?.is_expired ? (
              <span style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--accent-red)' }}>EXPIRED</span>
            ) : (
              <span style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--accent-green)', background: 'rgba(5,150,105,0.1)', padding: '2px 6px', borderRadius: 6 }}>
                🟢 {usage?.days_remaining ?? 30}d left
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ─── MAIN 2-COLUMN WORKSPACE: CONNECTION PANEL + CAMPAIGN COMPOSER ─── */}
      <div className="user-workspace-grid">

        {/* ─── LEFT: WHATSAPP SESSION & AUTHENTICATION ─── */}
        <div className="card" style={{ margin: 0 }}>
          <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <QrCode style={{ color: 'var(--accent-green)' }} size={20} />
              <div>
                <span style={{ display: 'block', lineHeight: 1.2 }}>WhatsApp Connection</span>
                {userId && (
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                    User #{userId} &bull; Session: <code style={{ fontSize: '0.66rem' }}>usr_{userId}_{selectedMode}</code>
                  </span>
                )}
              </div>
            </div>
            <span style={{
              fontSize: '0.72rem',
              padding: '3px 8px',
              borderRadius: 12,
              fontWeight: 800,
              textTransform: 'uppercase',
              background: (selectedMode === 'mode3' ? metaConfig?.status === 'connected' : isConnected) ? 'rgba(5,150,105,0.15)' : 'rgba(245,158,11,0.15)',
              color: (selectedMode === 'mode3' ? metaConfig?.status === 'connected' : isConnected) ? 'var(--accent-green)' : 'var(--accent-amber)'
            }}>
              {selectedMode === 'mode3' ? (metaConfig?.status === 'connected' ? 'META VERIFIED' : 'NOT CONFIGURED') : (isSwitchingMode ? 'SWITCHING...' : (session?.mode === selectedMode ? (session?.status?.toUpperCase() || 'NOT INITIALIZED') : 'NOT INITIALIZED'))}
            </span>
          </div>

          {/* Engine Selector (3 Engine Modes) */}
          <div style={{ margin: '14px 0 16px 0' }}>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', display: 'block', marginBottom: 6 }}>
              Select Active Engine Mode:
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
              {[
                { key: 'mode1', label: 'MODE 1', sub: 'Standard' },
                { key: 'mode2', label: 'MODE 2', sub: 'Advanced' },
                { key: 'mode3', label: 'MODE 3', sub: 'Business API' }
              ].map(m => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => handleSwitchMode(m.key)}
                  style={{
                    padding: '8px 4px',
                    borderRadius: 8,
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: selectedMode === m.key ? 'var(--accent-green)' : '#f1f5f9',
                    color: selectedMode === m.key ? '#ffffff' : '#475569',
                    border: '1px solid',
                    borderColor: selectedMode === m.key ? 'var(--accent-green)' : '#cbd5e1',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 2
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                    <Zap size={11} />
                    <span>{m.label}</span>
                  </div>
                  <span style={{ fontSize: '0.64rem', opacity: 0.85, fontWeight: 'normal' }}>{m.sub}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Connection Body */}
          {selectedMode === 'mode3' ? (
            /* ─── MODE 3: OFFICIAL META WHATSAPP BUSINESS & EVOLUTION CLOUD API ─── */
            metaConfig?.status === 'connected' ? (
              <div style={{
                background: 'linear-gradient(135deg, rgba(5,150,105,0.08) 0%, rgba(16,185,129,0.04) 100%)',
                border: '2px solid var(--accent-green)',
                borderRadius: 16,
                padding: '20px 16px',
                textAlign: 'center'
              }}>
                <div style={{
                  width: 50, height: 50, borderRadius: '50%',
                  background: 'var(--accent-green)', color: '#fff',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  margin: '0 auto 10px', boxShadow: '0 4px 12px rgba(5,150,105,0.3)'
                }}>
                  <CheckCircle2 size={28} />
                </div>
                <h4 style={{ margin: '0 0 4px 0', fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
                  Official WhatsApp Business Verified!
                </h4>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--accent-green)', marginBottom: 12 }}>
                  🟢 {metaConfig.verified_name || 'Business API Connected'}
                </div>

                <div style={{ background: '#ffffff', borderRadius: 10, padding: '10px 14px', border: '1px solid #e2e8f0', textAlign: 'left', fontSize: '0.78rem', marginBottom: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ color: 'var(--text-muted)' }}>Sender Number:</span>
                    <strong>{metaConfig.sender_number || 'Official Verified'}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ color: 'var(--text-muted)' }}>Phone Number ID:</span>
                    <span style={{ fontFamily: 'monospace' }}>{metaConfig.phone_number_id}</span>
                  </div>
                  {metaConfig.waba_id && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span style={{ color: 'var(--text-muted)' }}>WABA ID:</span>
                      <span style={{ fontFamily: 'monospace' }}>{metaConfig.waba_id}</span>
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Access Token:</span>
                    <span style={{ fontFamily: 'monospace' }}>{metaConfig.masked_token}</span>
                  </div>
                </div>

                <button
                  className="btn btn-secondary"
                  onClick={handleDisconnectMeta}
                  style={{ width: '100%', justifyContent: 'center', fontSize: '0.8rem', padding: '8px 12px' }}
                >
                  Disconnect / Reconfigure Credentials
                </button>
              </div>
            ) : (
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 16, padding: '18px 14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <Shield style={{ color: 'var(--accent-blue)' }} size={20} />
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#0f172a' }}>Connect Official WhatsApp Business</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Zero-ban risk official Business API</div>
                  </div>
                </div>

                {metaSaveError && (
                  <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid var(--accent-red)', padding: '8px 10px', borderRadius: 8, color: 'var(--accent-red)', fontSize: '0.76rem', marginBottom: 10 }}>
                    {metaSaveError}
                  </div>
                )}

                <form onSubmit={handleSaveMetaConfig}>
                  <div className="form-group" style={{ marginBottom: 10 }}>
                    <label style={{ fontSize: '0.76rem', fontWeight: 700 }}>Phone Number ID *</label>
                    <input
                      className="form-control"
                      placeholder="e.g. 102938475610293"
                      value={metaPhoneIdInput}
                      onChange={e => setMetaPhoneIdInput(e.target.value)}
                      style={{ fontSize: '0.82rem', padding: '6px 10px' }}
                      required
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 10 }}>
                    <label style={{ fontSize: '0.76rem', fontWeight: 700 }}>Permanent Access Token *</label>
                    <input
                      className="form-control"
                      type="password"
                      placeholder="EAAG... (Meta System User Token)"
                      value={metaTokenInput}
                      onChange={e => setMetaTokenInput(e.target.value)}
                      style={{ fontSize: '0.82rem', padding: '6px 10px' }}
                      required
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 10 }}>
                    <label style={{ fontSize: '0.76rem', fontWeight: 700 }}>WhatsApp Business Account ID (WABA ID)</label>
                    <input
                      className="form-control"
                      placeholder="e.g. 987654321098765"
                      value={metaWabaInput}
                      onChange={e => setMetaWabaInput(e.target.value)}
                      style={{ fontSize: '0.82rem', padding: '6px 10px' }}
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 14 }}>
                    <label style={{ fontSize: '0.76rem', fontWeight: 700 }}>Display Phone Number</label>
                    <input
                      className="form-control"
                      placeholder="e.g. +91 98765 43210"
                      value={metaSenderInput}
                      onChange={e => setMetaSenderInput(e.target.value)}
                      style={{ fontSize: '0.82rem', padding: '6px 10px' }}
                    />
                  </div>

                  <button
                    type="submit"
                    className="btn"
                    disabled={isSavingMeta}
                    style={{ width: '100%', justifyContent: 'center', background: 'var(--accent-blue)', fontSize: '0.82rem', padding: '9px 12px' }}
                  >
                    {isSavingMeta ? <><Loader2 size={14} className="wa-spin" /> Verifying with Meta...</> : <><Sparkles size={14} /> Connect & Verify Official API</>}
                  </button>
                </form>

                <div style={{ marginTop: 12, textAlign: 'center' }}>
                  <button
                    type="button"
                    onClick={() => setShowMetaGuide(!showMetaGuide)}
                    style={{ background: 'none', border: 'none', color: 'var(--accent-blue)', fontSize: '0.74rem', cursor: 'pointer', textDecoration: 'underline' }}
                  >
                    {showMetaGuide ? '▲ Hide setup guide' : '▼ Where do I get these credentials?'}
                  </button>
                  {showMetaGuide && (
                    <div style={{ marginTop: 8, padding: 10, background: '#ffffff', border: '1px dashed #cbd5e1', borderRadius: 8, textAlign: 'left', fontSize: '0.72rem', color: '#475569', lineHeight: 1.4 }}>
                      1. Go to <a href="https://developers.facebook.com" target="_blank" rel="noreferrer">developers.facebook.com</a> → Your App.<br />
                      2. Open WhatsApp → <strong>API Setup</strong>.<br />
                      3. Copy <strong>Phone Number ID</strong> and <strong>WhatsApp Business Account ID</strong>.<br />
                      4. In Meta Business Manager, generate a <strong>System User Permanent Token</strong> with <code>whatsapp_business_messaging</code> permission.
                    </div>
                  )}
                </div>
              </div>
            )
          ) : isConnected ? (
            <div style={{
              background: 'rgba(5,150,105,0.06)',
              border: '2px solid rgba(5,150,105,0.3)',
              borderRadius: 16,
              padding: '24px 16px',
              textAlign: 'center'
            }}>
              <div style={{
                width: 52,
                height: 52,
                borderRadius: '50%',
                background: 'var(--accent-green)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 12px'
              }}>
                <CheckCircle2 size={30} />
              </div>
              <h4 style={{ margin: '0 0 4px 0', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                WhatsApp Authenticated!
              </h4>
              <p style={{ fontSize: '0.82rem', color: '#64748b', margin: '0 0 16px 0' }}>
                Active on {selectedMode === 'mode1' ? 'Mode 1' : 'Mode 2'}
              </p>
              <button
                className="btn btn-secondary"
                onClick={handleLogoutSession}
                style={{ fontSize: '0.8rem', padding: '6px 14px' }}
              >
                Logout Session
              </button>
            </div>
          ) : isSwitchingMode || isStartingSession || (session?.mode === selectedMode && (session?.status === 'qr_pending' || session?.status === 'INITIALIZING') && !session?.qr_code) ? (
            <div style={{ textAlign: 'center', padding: '36px 16px', background: '#f8fafc', borderRadius: 14, border: '1px solid #e2e8f0' }}>
              <Loader2 size={36} className="wa-spin" color="var(--accent-green)" style={{ margin: '0 auto 12px' }} />
              <h4 style={{ margin: '0 0 6px 0', fontSize: '0.95rem', fontWeight: 700 }}>
                {isSwitchingMode ? 'Switching Mode...' : 'Generating QR Code...'}
              </h4>
              <p style={{ fontSize: '0.8rem', color: '#64748b', margin: 0 }}>
                Please wait a few seconds while WhatsApp engine initializes.
              </p>
            </div>
          ) : (session?.mode === selectedMode && session?.qr_code && session?.status === 'qr_pending') ? (
            <div style={{ textAlign: 'center', padding: '12px 0' }}>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: 12 }}>
                Scan QR Code with your WhatsApp:
              </p>
              <div style={{ background: '#ffffff', padding: 12, borderRadius: 14, display: 'inline-block', border: '1px solid #e2e8f0', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
                <img
                  src={session.qr_code.startsWith('data:image') ? session.qr_code : `data:image/png;base64,${session.qr_code}`}
                  alt="WhatsApp QR Code"
                  style={{ width: 220, height: 220, objectFit: 'contain', display: 'block' }}
                />
              </div>
              <p style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: 10 }}>
                ⏱️ Auto-refreshes every 5 seconds until scanned
              </p>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '24px 16px', background: '#f8fafc', borderRadius: 14, border: '1px solid #e2e8f0' }}>
              <WifiOff size={36} color="#94a3b8" style={{ margin: '0 auto 10px' }} />
              <h4 style={{ margin: '0 0 6px 0', fontSize: '0.95rem', fontWeight: 700 }}>No Active Session</h4>
              <p style={{ fontSize: '0.8rem', color: '#64748b', margin: '0 0 16px 0' }}>
                Click below to initialize the QR code for {selectedMode === 'mode1' ? 'Mode 1' : 'Mode 2'}.
              </p>
              <button
                className="btn"
                onClick={() => handleStartSession(selectedMode)}
                disabled={isStartingSession || isSwitchingMode}
                style={{ width: '100%', justifyContent: 'center', background: 'var(--accent-green)', padding: '10px 14px' }}
              >
                {isStartingSession ? <><Loader2 size={15} className="wa-spin" /> Starting Engine...</> : <><Play size={15} /> Start WhatsApp Session</>}
              </button>
            </div>
          )}
        </div>

        {/* ─── RIGHT: UNIFIED MULTI-MEDIA CAMPAIGN HUB ─── */}
        <div className="card" style={{ margin: 0 }}>

          {/* ─── MEDIA FORMAT TAB BAR ─── */}
          <div style={{
            display: 'flex',
            gap: 8,
            borderBottom: '1px solid #e2e8f0',
            paddingBottom: 12,
            marginBottom: 20,
            overflowX: 'auto'
          }}>
            {[
              ...(selectedMode === 'mode3'
                ? [
                    { id: 'template', label: '⚡ Official Meta Template', icon: LayoutTemplate },
                    { id: 'history', label: '📊 Campaign History', icon: History }
                  ]
                : [
                    { id: 'text', label: '💬 Text Message', icon: MessageSquare },
                    { id: 'photo', label: '🖼️ Bulk Photo', icon: Image },
                    { id: 'video', label: '🎥 Bulk Video', icon: Video },
                    { id: 'document', label: '📄 Bulk PDF / Doc', icon: FileText },
                    { id: 'history', label: '📊 Campaign History', icon: History }
                  ]
              )
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as MainTab)}
                style={{
                  padding: '9px 14px',
                  borderRadius: 10,
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: activeTab === tab.id ? 'var(--accent-green)' : '#f8fafc',
                  color: activeTab === tab.id ? '#ffffff' : '#475569',
                  border: '1px solid',
                  borderColor: activeTab === tab.id ? 'var(--accent-green)' : '#e2e8f0',
                  whiteSpace: 'nowrap',
                  transition: 'all 0.15s ease'
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* ─── TAB CONTENT: CAMPAIGN HISTORY ─── */}
          {activeTab === 'history' ? (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <h4 style={{ margin: 0, fontWeight: 800, color: '#0f172a' }}>Past Bulk Campaigns ({campaignLogs.length})</h4>
                <button className="btn btn-secondary" onClick={fetchCampaignHistory} style={{ fontSize: '0.78rem', padding: '6px 10px' }}>
                  <RefreshCw size={13} /> Refresh
                </button>
              </div>

              {campaignLogs.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '3rem 0', color: '#94a3b8' }}>
                  <History size={32} style={{ margin: '0 auto 8px', opacity: 0.5 }} />
                  <div>No campaign history recorded yet.</div>
                </div>
              ) : (
                <div className="table-responsive">
                  <table className="wa-table" style={{ width: '100%', fontSize: '0.82rem' }}>
                    <thead>
                      <tr>
                        <th>Date & Time</th>
                        <th>Campaign Name</th>
                        <th>Format</th>
                        <th>Total</th>
                        <th>Success</th>
                        <th>Failed</th>
                        <th>Engine</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {campaignLogs.map(c => (
                        <tr key={c.id}>
                          <td style={{ color: '#64748b' }}>{new Date(c.created_at).toLocaleString()}</td>
                          <td style={{ fontWeight: 700, color: '#0f172a' }}>{c.name}</td>
                          <td>
                            <span style={{ textTransform: 'uppercase', fontSize: '0.74rem', padding: '2px 8px', borderRadius: 8, background: '#f1f5f9', fontWeight: 700 }}>
                              {c.message_type}
                            </span>
                          </td>
                          <td style={{ fontWeight: 700 }}>{c.total_recipients}</td>
                          <td style={{ color: 'var(--accent-green)', fontWeight: 700 }}>{c.sent_count}</td>
                          <td style={{ color: c.failed_count > 0 ? 'var(--accent-red)' : '#64748b', fontWeight: 700 }}>{c.failed_count}</td>
                          <td>
                            <span style={{ padding: '2px 6px', borderRadius: 6, fontSize: '0.72rem', background: '#eff6ff', color: 'var(--accent-blue)', fontWeight: 700 }}>
                              {c.mode_used?.toUpperCase()}
                            </span>
                          </td>
                          <td>
                            <span style={{
                              padding: '2px 8px',
                              borderRadius: 12,
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              background: c.status === 'completed' ? 'rgba(5,150,105,0.1)' : 'rgba(239,68,68,0.1)',
                              color: c.status === 'completed' ? 'var(--accent-green)' : 'var(--accent-red)'
                            }}>
                              {c.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            /* ─── TAB CONTENT: MULTI-MEDIA CAMPAIGN DISPATCH FORM ─── */
            <form onSubmit={handleLaunchCampaign}>

              {/* ─── STEP 1: AUDIENCE SELECTOR ─── */}
              <div style={{ marginBottom: 20 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', marginBottom: 8 }}>
                  1. Target Audience Source
                </label>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8, marginBottom: 12 }}>
                  {[
                    { id: 'single', label: 'Single Number', icon: Phone },
                    { id: 'group', label: 'Saved Group List', icon: Users },
                    { id: 'csv', label: 'Upload CSV File', icon: FileSpreadsheet },
                    { id: 'paste', label: 'Paste Numbers', icon: Layers }
                  ].map(aud => (
                    <button
                      key={aud.id}
                      type="button"
                      onClick={() => setAudienceType(aud.id as AudienceType)}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 10,
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        background: audienceType === aud.id ? '#ffffff' : '#f8fafc',
                        border: '2px solid',
                        borderColor: audienceType === aud.id ? 'var(--accent-green)' : '#e2e8f0',
                        color: audienceType === aud.id ? 'var(--accent-green)' : '#475569',
                        boxShadow: audienceType === aud.id ? '0 2px 8px rgba(5,150,105,0.15)' : 'none',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6
                      }}
                    >
                      <aud.icon size={15} />
                      <span>{aud.label}</span>
                    </button>
                  ))}
                </div>

                {/* Audience Input Section based on Selection */}
                {audienceType === 'single' && (
                  <div className="form-group" style={{ margin: 0 }}>
                    <input
                      className="form-control"
                      placeholder="Recipient WhatsApp number (e.g. 919876543210)"
                      value={singleRecipient}
                      onChange={e => setSingleRecipient(e.target.value)}
                      required
                    />
                  </div>
                )}

                {audienceType === 'group' && (
                  <div style={{ display: 'flex', gap: 10 }}>
                    <select
                      className="form-control"
                      value={selectedGroupId}
                      onChange={e => setSelectedGroupId(e.target.value ? Number(e.target.value) : '')}
                      required
                    >
                      <option value="">-- Select Saved Contact Group --</option>
                      {savedGroups.map(g => (
                        <option key={g.id} value={g.id}>
                          {g.name} ({g.contact_count || 0} contacts)
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setIsContactModalOpen(true)}
                      style={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}
                    >
                      + Manage Groups
                    </button>
                  </div>
                )}

                {audienceType === 'csv' && (
                  <div>
                    <input
                      ref={csvFileRef}
                      type="file"
                      accept=".csv,.txt"
                      onChange={handleAudienceCsvChange}
                      style={{ display: 'none' }}
                    />
                    <div
                      onClick={() => csvFileRef.current?.click()}
                      style={{
                        border: '2px dashed #cbd5e1',
                        borderRadius: 12,
                        padding: '16px',
                        textAlign: 'center',
                        cursor: 'pointer',
                        background: uploadedCsvItems.length > 0 ? 'rgba(5,150,105,0.04)' : '#f8fafc'
                      }}
                    >
                      <Upload size={22} style={{ color: uploadedCsvItems.length > 0 ? 'var(--accent-green)' : '#94a3b8', margin: '0 auto 4px' }} />
                      <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#0f172a' }}>
                        {uploadedCsvFileName ? `${uploadedCsvFileName} (${uploadedCsvItems.length} recipients)` : 'Click to select CSV / TXT file'}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                        Supports <code>Name, Phone</code> columns or plain comma/newline phone list
                      </div>
                    </div>
                  </div>
                )}

                {audienceType === 'paste' && (
                  <div className="form-group" style={{ margin: 0 }}>
                    <textarea
                      className="form-control"
                      rows={3}
                      placeholder="Paste WhatsApp phone numbers (one per line or separated by commas)..."
                      value={pastedNumbers}
                      onChange={e => setPastedNumbers(e.target.value)}
                      style={{ fontFamily: 'monospace', fontSize: '0.82rem' }}
                      required
                    />
                  </div>
                )}
              </div>

              {/* ─── STEP 2: MEDIA UPLOADER (IF PHOTO / VIDEO / DOC TAB) ─── */}
              {(activeTab === 'photo' || activeTab === 'video' || activeTab === 'document') && (
                <div style={{ marginBottom: 20, background: '#f8fafc', padding: 16, borderRadius: 14, border: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase' }}>
                      2. {activeTab === 'photo' ? 'Photo / Image' : activeTab === 'video' ? 'Video File' : 'PDF Document'} Attachment
                    </span>

                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => setMediaSource('file')}
                        style={{
                          background: mediaSource === 'file' ? '#ffffff' : 'transparent',
                          border: mediaSource === 'file' ? '1px solid #cbd5e1' : 'none',
                          padding: '3px 8px',
                          borderRadius: 6,
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        Local File
                      </button>
                      <button
                        type="button"
                        onClick={() => setMediaSource('url')}
                        style={{
                          background: mediaSource === 'url' ? '#ffffff' : 'transparent',
                          border: mediaSource === 'url' ? '1px solid #cbd5e1' : 'none',
                          padding: '3px 8px',
                          borderRadius: 6,
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        Public URL
                      </button>
                    </div>
                  </div>

                  {mediaSource === 'file' ? (
                    <div>
                      <input
                        ref={mediaFileRef}
                        type="file"
                        accept={
                          activeTab === 'photo'
                            ? 'image/*'
                            : activeTab === 'video'
                            ? 'video/*'
                            : '.pdf,.doc,.docx,.xls,.xlsx,.txt'
                        }
                        onChange={e => setMediaFile(e.target.files?.[0] || null)}
                        style={{ display: 'none' }}
                      />
                      <div
                        onClick={() => mediaFileRef.current?.click()}
                        style={{
                          border: '2px dashed #cbd5e1',
                          borderRadius: 10,
                          padding: '14px',
                          textAlign: 'center',
                          cursor: 'pointer',
                          background: mediaFile ? '#ffffff' : '#f1f5f9'
                        }}
                      >
                        <Paperclip size={20} style={{ color: mediaFile ? 'var(--accent-green)' : '#94a3b8', margin: '0 auto 4px' }} />
                        <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#0f172a' }}>
                          {mediaFile ? `${mediaFile.name} (${(mediaFile.size / 1024).toFixed(1)} KB)` : `Click to choose ${activeTab} file`}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="form-group" style={{ margin: 0 }}>
                      <input
                        className="form-control"
                        type="url"
                        placeholder={`https://example.com/assets/${activeTab === 'photo' ? 'image.jpg' : activeTab === 'video' ? 'video.mp4' : 'invoice.pdf'}`}
                        value={mediaUrl}
                        onChange={e => setMediaUrl(e.target.value)}
                        required
                      />
                    </div>
                  )}

                  {activeTab === 'document' && (
                    <div className="form-group" style={{ marginTop: 10, marginBottom: 0 }}>
                      <label style={{ fontSize: '0.75rem' }}>Display Filename (for recipient)</label>
                      <input
                        className="form-control"
                        placeholder="e.g. Invoice_August_2026.pdf"
                        value={docFilename}
                        onChange={e => setDocFilename(e.target.value)}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* ─── MODE 3 TEMPLATE / MM API VIEW ─── */}
              {selectedMode === 'mode3' && activeTab === 'template' ? (
                <div style={{ marginBottom: 20 }}>
                  {/* MM API Onboarding & Marketing Optimization Bar */}
                  <div style={{
                    background: 'linear-gradient(135deg, rgba(37,99,235,0.06) 0%, rgba(59,130,246,0.02) 100%)',
                    border: '1px solid #bfdbfe',
                    borderRadius: 14,
                    padding: '14px 18px',
                    marginBottom: 16
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{
                          width: 36, height: 36, borderRadius: 10,
                          background: 'rgba(37,99,235,0.12)', color: 'var(--accent-blue)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center'
                        }}>
                          <Sparkles size={20} />
                        </div>
                        <div>
                          <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a' }}>
                            Marketing Messages API (MM API) & Cloud Engine
                          </div>
                          <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                            Meta Official High-Throughput Delivery &bull; Zero Number Ban Risk
                          </div>
                        </div>
                      </div>

                      {/* Onboarding / Eligibility Status Pill */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{
                          fontSize: '0.74rem',
                          fontWeight: 800,
                          padding: '4px 10px',
                          borderRadius: 20,
                          background: eligibilityData?.is_onboarded ? 'rgba(5,150,105,0.12)' : (eligibilityData?.is_eligible ? 'rgba(37,99,235,0.12)' : 'rgba(245,158,11,0.12)'),
                          color: eligibilityData?.is_onboarded ? 'var(--accent-green)' : (eligibilityData?.is_eligible ? 'var(--accent-blue)' : 'var(--accent-amber)')
                        }}>
                          {eligibilityData?.is_onboarded ? '🟢 MM API ONBOARDED' : (eligibilityData?.is_eligible ? '🔵 MM API ELIGIBLE' : '🟡 CLOUD API ACTIVE')}
                        </span>
                      </div>
                    </div>

                    {/* Marketing Messages Activity Sharing Toggle */}
                    <div style={{
                      marginTop: 12,
                      paddingTop: 10,
                      borderTop: '1px dashed #dbeafe',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 8
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.76rem', color: '#334155' }}>
                        <Share2 size={14} style={{ color: 'var(--accent-blue)' }} />
                        <span><strong>Event Activity Sharing:</strong> Share delivery & read stats with Meta for automated marketing optimization</span>
                      </div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: '0.78rem', fontWeight: 700 }}>
                        <input
                          type="checkbox"
                          checked={messageActivitySharing}
                          onChange={e => setMessageActivitySharing(e.target.checked)}
                          style={{ cursor: 'pointer' }}
                        />
                        <span>Enabled (Recommended)</span>
                      </label>
                    </div>
                  </div>

                  {/* Template Picker & Live Preview Card */}
                  <div style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 14,
                    padding: '16px',
                    marginBottom: 16
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                        2. Select Pre-Approved Meta Template
                      </label>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={fetchMode3TemplatesAndEligibility}
                        disabled={loadingTemplates}
                        style={{ fontSize: '0.74rem', padding: '4px 8px' }}
                      >
                        <RefreshCw size={12} className={loadingTemplates ? 'wa-spin' : ''} /> {loadingTemplates ? 'Refreshing...' : 'Sync Templates'}
                      </button>
                    </div>

                    {loadingTemplates ? (
                      <div style={{ textAlign: 'center', padding: '20px 0', color: '#64748b', fontSize: '0.82rem' }}>
                        <Loader2 size={20} className="wa-spin" style={{ margin: '0 auto 6px' }} />
                        <div>Fetching approved templates from Meta Cloud API...</div>
                      </div>
                    ) : mode3Templates.length === 0 ? (
                      <div style={{ background: '#fff', border: '1px dashed #cbd5e1', borderRadius: 10, padding: '16px', textAlign: 'center' }}>
                        <p style={{ margin: '0 0 8px 0', fontSize: '0.82rem', color: '#64748b' }}>
                          No templates found in your WhatsApp Business Account.
                        </p>
                        <a
                          href={`https://business.facebook.com/latest/whatsapp_manager/message_templates?business_id=${metaConfig?.waba_id || ''}`}
                          target="_blank"
                          rel="noreferrer"
                          style={{ fontSize: '0.78rem', color: 'var(--accent-blue)', fontWeight: 700, textDecoration: 'underline' }}
                        >
                          Open WhatsApp Manager to Create / Manage Templates &rarr;
                        </a>
                      </div>
                    ) : (
                      <div>
                        <select
                          className="form-control"
                          value={selectedTemplateName}
                          onChange={e => {
                            const name = e.target.value;
                            setSelectedTemplateName(name);
                            const t = mode3Templates.find(x => x.name === name);
                            setSelectedTemplate(t || null);
                          }}
                          style={{ fontSize: '0.85rem', fontWeight: 700, marginBottom: 12 }}
                        >
                          {mode3Templates.map(t => (
                            <option key={t.name} value={t.name}>
                              {t.name} ({t.category || 'MARKETING'}) - [{t.language?.toUpperCase() || 'EN'}] - {t.status || 'APPROVED'}
                            </option>
                          ))}
                        </select>

                        {/* Live Template Content Preview Box */}
                        {selectedTemplate && (
                          <div style={{
                            background: '#ffffff',
                            border: '1px solid #cbd5e1',
                            borderRadius: 12,
                            padding: '14px 16px',
                            boxShadow: '0 2px 8px rgba(0,0,0,0.03)'
                          }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                              <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                                Template Preview
                              </span>
                              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--accent-green)', background: 'rgba(5,150,105,0.1)', padding: '2px 8px', borderRadius: 6 }}>
                                {selectedTemplate.status}
                              </span>
                            </div>

                            {/* Template Header if present */}
                            {selectedTemplate.components?.find((c: any) => c.type === 'HEADER') && (
                              <div style={{ marginBottom: 10, padding: 8, background: '#f1f5f9', borderRadius: 8, fontSize: '0.78rem' }}>
                                <strong>Header: </strong>
                                {selectedTemplate.components.find((c: any) => c.type === 'HEADER')?.format || 'TEXT'}
                                {selectedTemplate.components.find((c: any) => c.type === 'HEADER')?.format === 'DOCUMENT' && (
                                  <div style={{ marginTop: 8 }}>
                                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, marginBottom: 4 }}>
                                      Attach PDF Document (Sales Invoice):
                                    </label>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                      <input
                                        type="file"
                                        id="mode3-header-pdf-file"
                                        accept=".pdf"
                                        onChange={e => {
                                          const f = e.target.files?.[0] || null;
                                          if (f) setTemplateHeaderFile(f);
                                        }}
                                        style={{ fontSize: '0.76rem' }}
                                      />
                                      {templateHeaderFile && (
                                        <button
                                          type="button"
                                          onClick={() => setTemplateHeaderFile(null)}
                                          style={{
                                            background: '#fee2e2',
                                            color: '#b91c1c',
                                            border: 'none',
                                            padding: '3px 8px',
                                            borderRadius: 6,
                                            fontSize: '0.7rem',
                                            fontWeight: 700,
                                            cursor: 'pointer'
                                          }}
                                        >
                                          Remove PDF
                                        </button>
                                      )}
                                    </div>
                                    {templateHeaderFile && (
                                      <div style={{ marginTop: 6, fontSize: '0.78rem', color: 'var(--accent-green)', fontWeight: 700 }}>
                                        📄 Attached: {templateHeaderFile.name} ({(templateHeaderFile.size / 1024).toFixed(1)} KB)
                                      </div>
                                    )}
                                    <div style={{ marginTop: 6, fontSize: '0.72rem', color: '#64748b' }}>Or enter public PDF link:</div>
                                    <input
                                      className="form-control"
                                      placeholder="https://example.com/invoice.pdf"
                                      value={templateHeaderMediaUrl}
                                      onChange={e => setTemplateHeaderMediaUrl(e.target.value)}
                                      style={{ fontSize: '0.78rem', marginTop: 2 }}
                                    />
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Template Body Text */}
                            <div style={{
                              whiteSpace: 'pre-wrap',
                              fontSize: '0.85rem',
                              color: '#0f172a',
                              lineHeight: 1.5,
                              fontFamily: 'system-ui, -apple-system, sans-serif',
                              background: '#f8fafc',
                              padding: '10px 12px',
                              borderRadius: 8,
                              border: '1px solid #e2e8f0'
                            }}>
                              {selectedTemplate.components?.find((c: any) => c.type === 'BODY')?.text || 'No body text'}
                            </div>

                            {/* Dynamic Variable Input Mapper */}
                            <div style={{ marginTop: 14 }}>
                              <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', display: 'block', marginBottom: 8 }}>
                                3. Map Template Variables (Dynamic Values)
                              </label>

                              {(() => {
                                const bodyText = selectedTemplate.components?.find((c: any) => c.type === 'BODY')?.text || '';
                                const matches = bodyText.match(/\{\{(\w+)\}\}/g) || [];
                                const uniqueVars: string[] = Array.from(new Set(matches.map((m: string) => m.replace(/[\{\}]/g, ''))));

                                if (uniqueVars.length === 0) {
                                  return (
                                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                                      This template has no dynamic variables. Ready to dispatch.
                                    </div>
                                  );
                                }

                                return (
                                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                                    {uniqueVars.map((v: string) => (
                                      <div key={v} style={{ background: '#f8fafc', padding: '8px 10px', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                                        <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--accent-blue)', marginBottom: 4 }}>
                                          Variable {'{{' + v + '}}'}:
                                        </div>
                                        <input
                                          className="form-control"
                                          placeholder={`e.g. name, balance, or static value`}
                                          value={templateVariableValues[v] || ''}
                                          onChange={e => {
                                            const val = e.target.value;
                                            setTemplateVariableValues(prev => ({ ...prev, [v]: val }));
                                          }}
                                          style={{ fontSize: '0.78rem', padding: '5px 8px' }}
                                        />
                                        <div style={{ display: 'flex', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                                          <button
                                            type="button"
                                            onClick={() => setTemplateVariableValues(prev => ({ ...prev, [v]: 'name' }))}
                                            style={{ fontSize: '0.66rem', background: '#e2e8f0', border: 'none', padding: '2px 5px', borderRadius: 4, cursor: 'pointer' }}
                                          >
                                            Customer Name
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setTemplateVariableValues(prev => ({ ...prev, [v]: 'phone' }))}
                                            style={{ fontSize: '0.66rem', background: '#e2e8f0', border: 'none', padding: '2px 5px', borderRadius: 4, cursor: 'pointer' }}
                                          >
                                            Phone
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setTemplateVariableValues(prev => ({ ...prev, [v]: v }))}
                                            style={{ fontSize: '0.66rem', background: '#dbeafe', color: 'var(--accent-blue)', border: 'none', padding: '2px 5px', borderRadius: 4, cursor: 'pointer', fontWeight: 700 }}
                                            title={`Bind to recipient CSV column '${v}'`}
                                          >
                                            Column "{v}"
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                );
                              })()}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* ─── STANDARD TEXT / PHOTO / VIDEO / DOC VIEW (MODES 1 & 2) ─── */
                <div style={{ marginBottom: 20 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                      {activeTab === 'text' ? '2. Message Content' : '3. Media Caption'}
                    </label>

                    {/* Dynamic variable chips */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Insert tag:</span>
                      <button
                        type="button"
                        onClick={() => setMessageBody(prev => prev + ' {{name}}')}
                        style={{ background: '#f1f5f9', border: '1px solid #cbd5e1', padding: '2px 6px', borderRadius: 6, fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', color: 'var(--accent-blue)' }}
                      >
                        {'{name}'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setMessageBody(prev => prev + ' {{phone}}')}
                        style={{ background: '#f1f5f9', border: '1px solid #cbd5e1', padding: '2px 6px', borderRadius: 6, fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', color: 'var(--accent-blue)' }}
                      >
                        {'{phone}'}
                      </button>
                    </div>
                  </div>

                  <textarea
                    className="form-control"
                    rows={4}
                    placeholder={activeTab === 'text' ? 'Type your message text...' : 'Enter optional photo/video/document caption...'}
                    value={messageBody}
                    onChange={e => setMessageBody(e.target.value)}
                    required={activeTab === 'text'}
                  />
                </div>
              )}

              {/* ─── STEP 4: ANTI-BAN THROTTLE (5s, 10s, 15s...) & QUOTA VERIFICATION ─── */}
              <div style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 14,
                padding: '16px 20px',
                marginBottom: 20
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                  <div>
                    <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                      Campaign Safety & Estimation
                    </span>
                    <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#0f172a', marginTop: 2 }}>
                      Recipients: <strong>{estimatedCount}</strong> &bull; Cost: <strong>{estimatedCount} SMS</strong> &bull; Balance: <strong>{remainingQuota} SMS</strong>
                    </div>
                  </div>

                  {usage?.is_expired && (
                    <span style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--accent-red)', background: 'rgba(239,68,68,0.1)', padding: '4px 10px', borderRadius: 8 }}>
                      ⚠️ Plan Expired on {usage?.expires_at ? new Date(usage.expires_at).toLocaleDateString() : 'N/A'}
                    </span>
                  )}
                </div>

                {/* Gap Delay: Mode 3 uses instant Meta Cloud throughput, Modes 1 & 2 use Anti-Ban Throttle */}
                {selectedMode === 'mode3' ? (
                  <div style={{ borderTop: '1px dashed #e2e8f0', paddingTop: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--accent-green)', fontSize: '0.8rem', fontWeight: 700 }}>
                      <CheckCircle2 size={16} />
                      <span>Official Meta Cloud API: Direct High-Speed Dispatch (Zero Delay / Anti-Ban throttle bypassed)</span>
                    </div>
                  </div>
                ) : (
                  <div style={{ borderTop: '1px dashed #e2e8f0', paddingTop: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Clock size={14} style={{ color: 'var(--accent-blue)' }} /> Inter-Message Gap Delay (Anti-Ban Protection):
                      </span>
                      <span style={{ fontSize: '0.76rem', color: 'var(--accent-blue)', fontWeight: 800 }}>
                        {(throttleDelay / 1000).toFixed(0)} Seconds per message
                      </span>
                    </div>

                    {/* Standard Preset Buttons */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                      {[
                        { s: 5, label: '5s (Fast)' },
                        { s: 10, label: '10s (Balanced)' },
                        { s: 15, label: '15s (Safe)' },
                        { s: 20, label: '20s' },
                        { s: 25, label: '25s' },
                        { s: 30, label: '30s (Anti-Ban)' },
                        { s: 45, label: '45s' },
                        { s: 60, label: '60s' }
                      ].map(item => (
                        <button
                          key={item.s}
                          type="button"
                          onClick={() => setThrottleDelay(item.s * 1000)}
                          style={{
                            padding: '5px 10px',
                            borderRadius: 8,
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            border: throttleDelay === item.s * 1000 ? '2px solid var(--accent-blue)' : '1px solid #cbd5e1',
                            background: throttleDelay === item.s * 1000 ? 'rgba(37,99,235,0.12)' : '#ffffff',
                            color: throttleDelay === item.s * 1000 ? 'var(--accent-blue)' : '#475569'
                          }}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>

                    <select
                      className="form-control"
                      style={{ fontSize: '0.82rem', padding: '6px 10px' }}
                      value={throttleDelay}
                      onChange={e => setThrottleDelay(Number(e.target.value))}
                    >
                      <option value={5000}>5.0 Seconds (Fast Standard)</option>
                      <option value={10000}>10.0 Seconds (Recommended Balanced)</option>
                      <option value={15000}>15.0 Seconds (Safe Anti-Ban Mode)</option>
                      <option value={20000}>20.0 Seconds (High Safety Mode)</option>
                      <option value={25000}>25.0 Seconds (Slow Anti-Ban)</option>
                      <option value={30000}>30.0 Seconds (Maximum Anti-Ban Protection)</option>
                      <option value={45000}>45.0 Seconds (Bulk Ultra-Safe)</option>
                      <option value={60000}>60.0 Seconds (1 Minute Throttle Guard)</option>
                    </select>
                  </div>
                )}
              </div>

              {/* ─── DISPATCH BUTTON ─── */}
              <button
                type="submit"
                className="btn"
                disabled={isDispatching || !isConnected || estimatedCount === 0 || estimatedCount > remainingQuota || usage?.is_expired}
                style={{
                  width: '100%',
                  justifyContent: 'center',
                  background: isConnected && !usage?.is_expired ? 'linear-gradient(135deg, #059669 0%, #10b981 100%)' : '#cbd5e1',
                  padding: '14px 20px',
                  fontSize: '0.95rem',
                  fontWeight: 800,
                  boxShadow: isConnected && !usage?.is_expired ? '0 8px 20px rgba(5,150,105,0.25)' : 'none'
                }}
              >
                {isDispatching ? (
                  <><Loader2 size={18} className="wa-spin" /> Dispatching Campaign ({liveProgress?.sent || 0}/{estimatedCount})...</>
                ) : usage?.is_expired ? (
                  <><Hourglass size={18} /> Plan Expired — Contact Admin to Renew</>
                ) : (
                  <><Send size={18} /> Launch {activeTab.toUpperCase()} Campaign to {estimatedCount} Recipient(s)</>
                )}
              </button>

            </form>
          )}

        </div>

      </div>

      {/* ─── RECENT DISPATCH LOGS TABLE ─── */}
      <div className="card" style={{ marginTop: 24 }}>
        <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Clock style={{ color: 'var(--accent-blue)' }} size={20} />
            <span>Recent Dispatch Logs ({messageLogs.length})</span>
          </div>
          <button className="btn btn-secondary" onClick={() => fetchUserStatus(selectedMode)} style={{ fontSize: '0.78rem', padding: '6px 12px' }}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>

        <div className="table-responsive" style={{ marginTop: 14 }}>
          <table className="wa-table" style={{ width: '100%', fontSize: '0.82rem' }}>
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Recipient</th>
                <th>Type</th>
                <th>Mode Engine Used</th>
                <th>Status</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {messageLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8' }}>
                    No messages dispatched yet. Launch a campaign above to see live records.
                  </td>
                </tr>
              ) : (
                messageLogs.map((log, idx) => (
                  <tr key={log.id || idx}>
                    <td style={{ color: '#64748b' }}>{new Date(log.sent_at).toLocaleTimeString()}</td>
                    <td style={{ fontWeight: 700, fontFamily: 'monospace', color: '#0f172a' }}>{log.to_number}</td>
                    <td>
                      <span style={{ textTransform: 'uppercase', fontSize: '0.72rem', padding: '2px 6px', borderRadius: 6, background: '#f1f5f9', fontWeight: 700 }}>
                        {log.message_type}
                      </span>
                    </td>
                    <td>
                      <span style={{ padding: '2px 8px', borderRadius: 12, fontSize: '0.74rem', background: '#eff6ff', color: 'var(--accent-blue)', fontWeight: 700 }}>
                        {log.mode_used?.toUpperCase()}
                      </span>
                    </td>
                    <td>
                      <span style={{
                        padding: '2px 8px',
                        borderRadius: 12,
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        background: log.status === 'sent' ? 'rgba(5,150,105,0.1)' : 'rgba(239,68,68,0.1)',
                        color: log.status === 'sent' ? 'var(--accent-green)' : 'var(--accent-red)'
                      }}>
                        {log.status.toUpperCase()}
                      </span>
                    </td>
                    <td style={{ color: log.error_reason ? 'var(--accent-red)' : '#64748b', fontSize: '0.78rem' }}>
                      {log.error_reason || 'Clean send'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ─── MODAL: CONTACT BOOK & GROUPS MANAGER ─── */}
      <ContactManagerModal
        token={token}
        isOpen={isContactModalOpen}
        onClose={() => {
          setIsContactModalOpen(false);
          fetchContactGroups();
        }}
        onSelectGroupForCampaign={(group) => {
          setAudienceType('group');
          setSelectedGroupId(group.id);
          showToast(`Targeting group: ${group.name} (${group.contact_count} contacts)`, 'success');
        }}
      />

      {/* ─── MODAL: MY SMS QUOTA & VALIDITY HISTORY ─── */}
      {isCreditHistoryModalOpen && (
        <div className="wa-modal-overlay">
          <div className="wa-modal-card" style={{ maxWidth: 750 }}>
            <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <History style={{ color: 'var(--accent-blue)' }} size={22} />
                <div>
                  <span style={{ fontWeight: 800 }}>My SMS Quota & Plan Validity History</span>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 'normal' }}>
                    Audit log of all SMS quota recharges and validity extensions assigned by your Reseller Admin
                  </div>
                </div>
              </div>
              <button onClick={() => setIsCreditHistoryModalOpen(false)} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <XCircle size={20} />
              </button>
            </div>

            <div style={{ marginTop: 16 }}>
              {creditHistoryLoading ? (
                <div style={{ textAlign: 'center', padding: '3rem 0', color: 'var(--text-muted)' }}>
                  <Loader2 size={24} className="wa-spin" style={{ margin: '0 auto 8px' }} />
                  <div>Loading your credit history...</div>
                </div>
              ) : creditHistoryList.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '3rem 0', color: 'var(--text-muted)' }}>
                  <History size={32} style={{ margin: '0 auto 8px', opacity: 0.5 }} />
                  <div>No credit allocation records found.</div>
                </div>
              ) : (
                <div className="table-responsive">
                  <table className="wa-table" style={{ width: '100%', fontSize: '0.84rem' }}>
                    <thead>
                      <tr>
                        <th>Date & Time</th>
                        <th>Type</th>
                        <th>SMS Allocated</th>
                        <th>Total Quota Balance</th>
                        <th>Plan Validity</th>
                        <th>Expires On</th>
                      </tr>
                    </thead>
                    <tbody>
                      {creditHistoryList.map(item => (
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
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid var(--border-color)', paddingTop: 14, marginTop: 16 }}>
              <button className="btn" onClick={() => setIsCreditHistoryModalOpen(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
