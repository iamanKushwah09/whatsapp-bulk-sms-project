import axios from 'axios';

const VENDOR_URL = (import.meta.env.VITE_VENDOR_URL || 'http://localhost:5001').replace(/\/+$/, '');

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
}

export interface UserSession {
  id: number;
  mode: 'mode1' | 'mode2' | 'mode3';
  status: 'qr_pending' | 'connected' | 'disconnected' | 'failed';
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
export async function getUserUsage(): Promise<UserUsageResponse> {
  const res = await axios.get(`${VENDOR_URL}/user/usage`, getAuthHeaders());
  return res.data;
}

/** Get QR code and status for active WhatsApp session */
export async function getSessionQr(): Promise<{ session: UserSession | null }> {
  const res = await axios.get(`${VENDOR_URL}/user/session/qr`, getAuthHeaders());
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

/** Send single text message */
export async function sendMessage(to: string, message: string): Promise<{ message: string; to: string }> {
  const res = await axios.post(`${VENDOR_URL}/user/send`, { to, message }, getAuthHeaders());
  return res.data;
}

/** Send bulk text messages */
export async function sendBulk(list: Array<{ to: string; message: string }>): Promise<{ message: string; summary: { total: number; sent: number; failed: number } }> {
  const res = await axios.post(`${VENDOR_URL}/user/send/bulk`, { list }, getAuthHeaders());
  return res.data;
}

/** Send photo/image (base64 or URL) */
export async function sendPhoto(to: string, media: string, caption?: string): Promise<{ success: boolean; message: string; to: string }> {
  const payload = media.startsWith('data:') ? { to, base64: media, caption } : { to, path: media, caption };
  const res = await axios.post(`${VENDOR_URL}/user/send/photo`, payload, getAuthHeaders());
  return res.data;
}

/** Send video (base64 or URL) */
export async function sendVideo(to: string, media: string, caption?: string): Promise<{ success: boolean; message: string; to: string }> {
  const payload = media.startsWith('data:') ? { to, base64: media, caption } : { to, path: media, caption };
  const res = await axios.post(`${VENDOR_URL}/user/send/video`, payload, getAuthHeaders());
  return res.data;
}

/** Send document (base64 or URL) */
export async function sendDocument(to: string, media: string, filename?: string, caption?: string): Promise<{ success: boolean; message: string; to: string }> {
  const payload = media.startsWith('data:') ? { to, base64: media, filename, caption } : { to, path: media, filename, caption };
  const res = await axios.post(`${VENDOR_URL}/user/send/document`, payload, getAuthHeaders());
  return res.data;
}

/** Logout WhatsApp session in the active engine */
export async function logout(): Promise<{ success: boolean; message: string }> {
  const res = await axios.post(`${VENDOR_URL}/user/session/logout`, {}, getAuthHeaders());
  return res.data;
}
