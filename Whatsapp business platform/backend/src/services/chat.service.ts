import axios from 'axios';
import { getDbPool, isFallback, memoryDb } from '../db/connection';
import { configManager } from '../config/configManager';
import { formatRecipientNumber } from './metaCloudApi.service';
import { emitToUser } from './socket.service';

export interface ParsedMetaMessage {
  messageType: string;
  body: string;
  mediaId?: string;
  mediaMime?: string;
  mediaFilename?: string;
}

/**
 * Normalize phone number to digits-only for consistent conversation matching.
 */
export function normalizePhone(phone: string): string {
  return formatRecipientNumber(String(phone || '').replace(/[^\d]/g, ''));
}

/**
 * Compute whether the 24-hour Meta Customer Service Window is currently open.
 */
export function isWindowOpen(lastCustomerMessageAt?: string | Date | null): boolean {
  if (!lastCustomerMessageAt) return false;
  if (lastCustomerMessageAt instanceof Date) {
    const ts = lastCustomerMessageAt.getTime();
    return !Number.isNaN(ts) && Date.now() - ts < 24 * 60 * 60 * 1000;
  }
  const raw = String(lastCustomerMessageAt).trim();
  if (!raw) return false;
  const ts = Date.parse(raw.includes('Z') || raw.includes('+')
    ? raw
    : raw.replace(' ', 'T') + 'Z');
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts < 24 * 60 * 60 * 1000;
}

/**
 * Resolve the platform user_id that owns a given Meta phone_number_id.
 */
export async function findUserByPhoneNumberId(phoneNumberId?: string): Promise<number | null> {
  if (!phoneNumberId) return null;

  if (isFallback()) {
    const match = memoryDb.meta_configs.find((c) => c.phone_number_id === phoneNumberId);
    return match ? match.user_id : null;
  }

  const pool = await getDbPool();
  if (!pool) return null;

  const [rows]: any = await pool.query(
    'SELECT user_id FROM meta_configs WHERE phone_number_id = ? ORDER BY id DESC LIMIT 1',
    [phoneNumberId]
  );
  return rows && rows.length > 0 ? Number(rows[0].user_id) : null;
}

/**
 * Extract readable text, type, and media metadata from any Meta webhook message object.
 */
export function extractMetaMessageContent(msg: any): ParsedMetaMessage {
  const type = msg?.type || 'text';

  if (type === 'text') {
    return { messageType: 'text', body: msg.text?.body || '' };
  }

  if (type === 'image' || type === 'video' || type === 'audio' || type === 'document' || type === 'sticker') {
    const media = msg[type] || {};
    const labelMap: Record<string, string> = {
      image: 'Photo',
      video: 'Video',
      audio: 'Audio',
      document: media.filename || 'Document',
      sticker: 'Sticker'
    };
    return {
      messageType: type,
      body: media.caption || `[${labelMap[type] || type}]`,
      mediaId: media.id,
      mediaMime: media.mime_type,
      mediaFilename: media.filename
    };
  }

  if (type === 'button') {
    return { messageType: 'interactive', body: msg.button?.text || '[Button Reply]' };
  }

  if (type === 'interactive') {
    const ir = msg.interactive || {};
    const reply = ir.button_reply?.title || ir.list_reply?.title || '[Interactive Reply]';
    return { messageType: 'interactive', body: reply };
  }

  if (type === 'location') {
    const loc = msg.location || {};
    return {
      messageType: 'text',
      body: `📍 Location: ${loc.name || ''} (${loc.latitude}, ${loc.longitude})`.trim()
    };
  }

  return { messageType: type, body: `[${type}]` };
}

/**
 * Upsert a conversation row and return the latest conversation record.
 */
export async function upsertConversation(params: {
  userId: number;
  phoneNumberId: string;
  customerPhone: string;
  customerName?: string | null;
  lastMessagePreview: string;
  lastMessageType: string;
  messageIsoTime: string;
  isInboundCustomer: boolean;
  incrementUnread: boolean;
}): Promise<any> {
  const phone = normalizePhone(params.customerPhone);
  const {
    userId,
    phoneNumberId,
    customerName,
    lastMessagePreview,
    lastMessageType,
    messageIsoTime,
    isInboundCustomer,
    incrementUnread
  } = params;

  if (isFallback()) {
    let conv = memoryDb.conversations.find(
      (c) => c.user_id === userId && c.phone_number_id === phoneNumberId && c.customer_phone === phone
    );
    if (!conv) {
      conv = {
        id: memoryDb.conversations.length + 1,
        user_id: userId,
        phone_number_id: phoneNumberId,
        customer_phone: phone,
        customer_name: customerName || null,
        last_message_preview: lastMessagePreview,
        last_message_type: lastMessageType,
        last_message_at: messageIsoTime,
        last_customer_message_at: isInboundCustomer ? messageIsoTime : null,
        unread_count: incrementUnread ? 1 : 0,
        created_at: messageIsoTime,
        updated_at: messageIsoTime
      };
      memoryDb.conversations.push(conv);
    } else {
      if (customerName && !conv.customer_name) conv.customer_name = customerName;
      if (!conv.last_message_at || messageIsoTime >= conv.last_message_at) {
        conv.last_message_preview = lastMessagePreview;
        conv.last_message_type = lastMessageType;
        conv.last_message_at = messageIsoTime;
      }
      if (isInboundCustomer && (!conv.last_customer_message_at || messageIsoTime >= conv.last_customer_message_at)) {
        conv.last_customer_message_at = messageIsoTime;
      }
      if (incrementUnread) conv.unread_count = (conv.unread_count || 0) + 1;
      conv.updated_at = new Date().toISOString();
    }
    return { ...conv, window_open: isWindowOpen(conv.last_customer_message_at) };
  }

  const pool = await getDbPool();
  if (!pool) return null;

  const [existingRows]: any = await pool.query(
    'SELECT * FROM conversations WHERE user_id = ? AND phone_number_id = ? AND customer_phone = ? LIMIT 1',
    [userId, phoneNumberId, phone]
  );

  let convId: number;
  if (!existingRows || existingRows.length === 0) {
    const [res]: any = await pool.query(
      `INSERT INTO conversations
       (user_id, phone_number_id, customer_phone, customer_name, last_message_preview, last_message_type, last_message_at, last_customer_message_at, unread_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        phoneNumberId,
        phone,
        customerName || null,
        lastMessagePreview,
        lastMessageType,
        messageIsoTime,
        isInboundCustomer ? messageIsoTime : null,
        incrementUnread ? 1 : 0
      ]
    );
    convId = res.insertId;
  } else {
    const existing = existingRows[0];
    convId = existing.id;
    const toMs = (v: any): number => {
      if (!v) return 0;
      if (v instanceof Date) return v.getTime();
      const s = String(v).trim();
      return Date.parse(s.includes('Z') || s.includes('+') ? s : s.replace(' ', 'T') + 'Z') || 0;
    };
    const newMsgMs = toMs(messageIsoTime);
    const shouldUpdateLast = !existing.last_message_at || newMsgMs >= toMs(existing.last_message_at);
    const shouldUpdateCustTs =
      isInboundCustomer && (!existing.last_customer_message_at || newMsgMs >= toMs(existing.last_customer_message_at));

    await pool.query(
      `UPDATE conversations SET
        customer_name = COALESCE(?, customer_name),
        last_message_preview = CASE WHEN ? THEN ? ELSE last_message_preview END,
        last_message_type = CASE WHEN ? THEN ? ELSE last_message_type END,
        last_message_at = CASE WHEN ? THEN ? ELSE last_message_at END,
        last_customer_message_at = CASE WHEN ? THEN ? ELSE last_customer_message_at END,
        unread_count = unread_count + ?,
        updated_at = NOW()
       WHERE id = ?`,
      [
        customerName || null,
        shouldUpdateLast ? 1 : 0,
        lastMessagePreview,
        shouldUpdateLast ? 1 : 0,
        lastMessageType,
        shouldUpdateLast ? 1 : 0,
        messageIsoTime,
        shouldUpdateCustTs ? 1 : 0,
        messageIsoTime,
        incrementUnread ? 1 : 0,
        convId
      ]
    );
  }

  const [updatedRows]: any = await pool.query('SELECT * FROM conversations WHERE id = ? LIMIT 1', [convId]);
  const conv = updatedRows?.[0];
  return conv ? { ...conv, window_open: isWindowOpen(conv.last_customer_message_at) } : null;
}

/**
 * Save a message (with meta_message_id deduplication) and emit real-time Socket.IO events.
 */
export async function recordChatMessage(params: {
  userId: number;
  phoneNumberId: string;
  customerPhone: string;
  customerName?: string | null;
  metaMessageId?: string | null;
  direction: 'inbound' | 'outbound';
  source: 'customer' | 'web_inbox' | 'mobile_app' | 'campaign' | 'history_sync';
  messageType: string;
  body: string;
  mediaId?: string;
  mediaUrl?: string;
  mediaMime?: string;
  mediaFilename?: string;
  status: string;
  errorMessage?: string;
  timestampMs?: number;
  emitRealtime?: boolean;
}): Promise<{ conversation: any; message: any; deduplicated?: boolean } | null> {
  const tsMs = params.timestampMs || Date.now();
  const isoTime = new Date(tsMs).toISOString().slice(0, 19).replace('T', ' ');
  const isInboundCustomer = params.direction === 'inbound';
  const incrementUnread = isInboundCustomer && params.source !== 'history_sync';

  // Deduplicate by meta_message_id so webhook retries & Coexistence echoes never duplicate
  if (params.metaMessageId) {
    if (isFallback()) {
      const dup = memoryDb.messages.find((m) => m.meta_message_id === params.metaMessageId);
      if (dup) return { conversation: null, message: dup, deduplicated: true };
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [dupRows]: any = await pool.query(
          'SELECT id FROM messages WHERE meta_message_id = ? LIMIT 1',
          [params.metaMessageId]
        );
        if (dupRows && dupRows.length > 0) {
          return { conversation: null, message: dupRows[0], deduplicated: true };
        }
      }
    }
  }

  const conversation = await upsertConversation({
    userId: params.userId,
    phoneNumberId: params.phoneNumberId,
    customerPhone: params.customerPhone,
    customerName: params.customerName,
    lastMessagePreview: params.body.slice(0, 160),
    lastMessageType: params.messageType,
    messageIsoTime: isoTime,
    isInboundCustomer,
    incrementUnread
  });

  if (!conversation) return null;

  let savedMessage: any;
  if (isFallback()) {
    savedMessage = {
      id: memoryDb.messages.length + 1,
      conversation_id: conversation.id,
      user_id: params.userId,
      meta_message_id: params.metaMessageId || null,
      direction: params.direction,
      source: params.source,
      message_type: params.messageType,
      body: params.body,
      media_id: params.mediaId || null,
      media_url: params.mediaUrl || null,
      media_mime: params.mediaMime || null,
      media_filename: params.mediaFilename || null,
      status: params.status,
      error_message: params.errorMessage || null,
      timestamp_ms: tsMs,
      created_at: isoTime
    };
    memoryDb.messages.push(savedMessage);
  } else {
    const pool = await getDbPool();
    if (!pool) return null;
    const [ins]: any = await pool.query(
      `INSERT INTO messages
       (conversation_id, user_id, meta_message_id, direction, source, message_type, body, media_id, media_url, media_mime, media_filename, status, error_message, timestamp_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        conversation.id,
        params.userId,
        params.metaMessageId || null,
        params.direction,
        params.source,
        params.messageType,
        params.body,
        params.mediaId || null,
        params.mediaUrl || null,
        params.mediaMime || null,
        params.mediaFilename || null,
        params.status,
        params.errorMessage || null,
        tsMs
      ]
    );
    const [msgRows]: any = await pool.query('SELECT * FROM messages WHERE id = ? LIMIT 1', [ins.insertId]);
    savedMessage = msgRows?.[0];
  }

  if (params.emitRealtime !== false && savedMessage) {
    emitToUser(params.userId, 'chat:message', { conversation, message: savedMessage });
  }

  return { conversation, message: savedMessage };
}

/**
 * Update delivery/read status on a chat message and notify the frontend in real time.
 */
export async function updateChatMessageStatus(
  metaMessageId: string,
  status: string,
  errorMessage?: string
): Promise<void> {
  if (!metaMessageId || !status) return;

  if (isFallback()) {
    const msg = memoryDb.messages.find((m) => m.meta_message_id === metaMessageId);
    if (msg) {
      msg.status = status;
      if (errorMessage) msg.error_message = errorMessage;
      emitToUser(msg.user_id, 'chat:status', {
        conversation_id: msg.conversation_id,
        meta_message_id: metaMessageId,
        status,
        error_message: errorMessage || null
      });
    }
    return;
  }

  const pool = await getDbPool();
  if (!pool) return;

  const [rows]: any = await pool.query(
    'SELECT id, user_id, conversation_id FROM messages WHERE meta_message_id = ? LIMIT 1',
    [metaMessageId]
  );
  if (!rows || rows.length === 0) return;

  const target = rows[0];
  await pool.query(
    'UPDATE messages SET status = ?, error_message = COALESCE(?, error_message) WHERE id = ?',
    [status, errorMessage || null, target.id]
  );

  emitToUser(Number(target.user_id), 'chat:status', {
    conversation_id: Number(target.conversation_id),
    meta_message_id: metaMessageId,
    status,
    error_message: errorMessage || null
  });
}

/**
 * Fetch temporary Meta CDN URL for a media_id and stream its binary content.
 */
export async function downloadMetaMedia(
  mediaId: string,
  accessToken: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const cfg = configManager.getConfig();
  const graphBase = cfg.WA_BUSINESS_URL || 'https://graph.facebook.com';
  const graphVer = cfg.WA_BUSINESS_VERSION || 'v21.0';

  const metaRes = await axios.get(`${graphBase}/${graphVer}/${mediaId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    timeout: 15000
  });

  const downloadUrl = metaRes.data?.url;
  const mimeType = metaRes.data?.mime_type || 'application/octet-stream';
  if (!downloadUrl) return null;

  const fileRes = await axios.get(downloadUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
    responseType: 'arraybuffer',
    timeout: 30000
  });

  return { buffer: Buffer.from(fileRes.data), mimeType };
}
