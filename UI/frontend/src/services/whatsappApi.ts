import axios from 'axios';

const VENDOR_URL = (import.meta.env.VITE_VENDOR_URL || import.meta.env.VITE_API_URL || 'http://localhost:5001').replace(/\/+$/, '');

// Helper to get auth header with token
const getAuthHeaders = () => {
  const token = localStorage.getItem('vendor_user_token') || '';
  return {
    headers: {
      Authorization: `Bearer ${token}`
    }
  };
};

export interface UserUsage {
  sms_quota_allocated: number;
  sms_quota_used: number;
  sms_quota_remaining: number;
  validity_days?: number;
  expires_at?: string | null;
  days_remaining?: number;
  is_expired?: boolean;
}

export async function getUserQuotaHistory(): Promise<{ history: any[] }> {
  const res = await axios.get(`${VENDOR_URL}/user/quota-history`, getAuthHeaders());
  return res.data;
}

export interface UserSession {
  id: number;
  mode: 'mode1' | 'mode2' | 'mode3';
  status: 'qr_pending' | 'connected' | 'disconnected' | 'failed' | 'INITIALIZING';
  qr_code: string | null;
  phone_number?: string;
  failure_count?: number;
}

export interface UserUsageResponse {
  usage: UserUsage;
  current_session: UserSession | null;
  allowed_modes: string[];
  message_logs: Array<{
    id: number;
    session_id: number;
    to_number: string;
    message_type: string;
    status: 'queued' | 'sent' | 'delivered' | 'failed';
    mode_used: string;
    error_reason: string | null;
    sent_at: string;
  }>;
}

// ─── API Functions ──────────────────────────────────────────────────

/** Get quota usage, current session, allowed modes, and dispatch logs */
export async function getUserUsage(mode?: string): Promise<UserUsageResponse> {
  const url = mode ? `${VENDOR_URL}/user/usage?mode=${encodeURIComponent(mode)}` : `${VENDOR_URL}/user/usage`;
  const res = await axios.get(url, getAuthHeaders());
  return res.data;
}

/** Get QR code and status for active WhatsApp session */
export async function getSessionQr(mode?: string): Promise<{ session: UserSession | null }> {
  const url = mode ? `${VENDOR_URL}/user/session/qr?mode=${encodeURIComponent(mode)}` : `${VENDOR_URL}/user/session/qr`;
  const res = await axios.get(url, getAuthHeaders());
  return res.data;
}

/** Initialize a session for the specified mode (e.g. 'mode1' or 'mode2') */
export async function startSession(mode: string): Promise<{ session: UserSession }> {
  const res = await axios.post(`${VENDOR_URL}/user/session/start`, { mode }, getAuthHeaders());
  return res.data;
}

/** Switch mode */
export async function switchMode(newMode: string): Promise<{ session: UserSession }> {
  const res = await axios.post(`${VENDOR_URL}/user/session/switch-mode`, { newMode }, getAuthHeaders());
  return res.data;
}
export const switchSessionMode = switchMode;

/** Reset User Password (First Login) */
export async function resetUserPassword(password: string): Promise<{ message: string }> {
  const res = await axios.post(`${VENDOR_URL}/user/reset-password`, { password }, getAuthHeaders());
  return res.data;
}

/** Send single text message */
export async function sendMessage(to: string, message: string, mode?: string): Promise<{ message: string; to: string }> {
  const res = await axios.post(`${VENDOR_URL}/user/send`, { to, message, mode }, getAuthHeaders());
  return res.data;
}

/** Send bulk text messages */
export async function sendBulk(list: Array<{ to: string; message: string }>, mode?: string): Promise<{ message: string; summary: { total: number; sent: number; failed: number } }> {
  const res = await axios.post(`${VENDOR_URL}/user/send/bulk`, { list, mode }, getAuthHeaders());
  return res.data;
}

/** Send photo/image (base64 or URL) */
export async function sendPhoto(to: string, media: string, caption?: string, mode?: string): Promise<{ success: boolean; message: string; to: string }> {
  const payload = media.startsWith('data:') ? { to, base64: media, caption, mode } : { to, path: media, caption, mode };
  const res = await axios.post(`${VENDOR_URL}/user/send/photo`, payload, getAuthHeaders());
  return res.data;
}

/** Send video (base64 or URL) */
export async function sendVideo(to: string, media: string, caption?: string, mode?: string): Promise<{ success: boolean; message: string; to: string }> {
  const payload = media.startsWith('data:') ? { to, base64: media, caption, mode } : { to, path: media, caption, mode };
  const res = await axios.post(`${VENDOR_URL}/user/send/video`, payload, getAuthHeaders());
  return res.data;
}

/** Send document (base64 or URL) */
export async function sendDocument(to: string, media: string, filename?: string, caption?: string, mode?: string): Promise<{ success: boolean; message: string; to: string }> {
  const payload = media.startsWith('data:') ? { to, base64: media, filename, caption, mode } : { to, path: media, filename, caption, mode };
  const res = await axios.post(`${VENDOR_URL}/user/send/document`, payload, getAuthHeaders());
  return res.data;
}

/** Logout WhatsApp session in the active engine */
export async function logout(mode?: string): Promise<{ success: boolean; message: string }> {
  const res = await axios.post(`${VENDOR_URL}/user/session/logout`, { mode }, getAuthHeaders());
  return res.data;
}
export const logoutSession = logout;

// ─── Official Meta WhatsApp Business Cloud API Helpers ──────────────

export interface MetaBusinessConfigData {
  id?: number;
  waba_id?: string;
  phone_number_id: string;
  access_token?: string;
  masked_token?: string;
  sender_number?: string;
  verified_name?: string;
  status: 'connected' | 'disconnected';
}

/** Save and verify Official Meta WhatsApp Business Cloud API credentials */
export async function saveMetaBusinessConfig(data: {
  waba_id?: string;
  phone_number_id: string;
  access_token: string;
  sender_number?: string;
}): Promise<{ success: boolean; message: string; config: MetaBusinessConfigData }> {
  const res = await axios.post(`${VENDOR_URL}/user/meta-business/config`, data, getAuthHeaders());
  return res.data;
}

/** Get saved Meta Business credentials (masked token) */
export async function getMetaBusinessConfig(): Promise<{ config: MetaBusinessConfigData | null }> {
  const res = await axios.get(`${VENDOR_URL}/user/meta-business/config`, getAuthHeaders());
  return res.data;
}

/** Disconnect Official Meta Business account */
export async function disconnectMetaBusinessConfig(): Promise<{ success: boolean; message: string }> {
  const res = await axios.post(`${VENDOR_URL}/user/meta-business/disconnect`, {}, getAuthHeaders());
  return res.data;
}

/** Fetch Approved Message Templates for Mode 3 */
export async function getMode3Templates(): Promise<{ templates: any[] }> {
  const res = await axios.get(`${VENDOR_URL}/user/mode3/templates`, getAuthHeaders());
  return res.data;
}

/** Check Marketing Messages API Onboarding & Eligibility Status for Mode 3 */
export async function getMode3Eligibility(): Promise<{
  status: string;
  waba_id?: string;
  is_eligible: boolean;
  is_onboarded: boolean;
  raw?: any;
}> {
  const res = await axios.get(`${VENDOR_URL}/user/mode3/eligibility`, getAuthHeaders());
  return res.data;
}
