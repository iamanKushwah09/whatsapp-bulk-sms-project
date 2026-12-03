import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { getDbPool, isFallback, memoryDb } from '../db/connection';
import {
  getMetaConfig,
  sendMediaMessage,
  sendTemplateMessage,
  sendTextMessage,
  uploadMediaToMeta
} from '../services/metaCloudApi.service';
import {
  downloadMetaMedia,
  isWindowOpen,
  normalizePhone,
  recordChatMessage,
  upsertConversation
} from '../services/chat.service';
import { emitToUser } from '../services/socket.service';

/**
 * Helper to fetch a single conversation owned by the authenticated user.
 */
async function getOwnedConversation(userId: number, conversationId: number): Promise<any | null> {
  if (isFallback()) {
    return memoryDb.conversations.find((c) => c.id === conversationId && c.user_id === userId) || null;
  }
  const pool = await getDbPool();
  if (!pool) return null;
  const [rows]: any = await pool.query(
    'SELECT * FROM conversations WHERE id = ? AND user_id = ? LIMIT 1',
    [conversationId, userId]
  );
  return rows?.[0] || null;
}

/**
 * GET /api/chats
 * List all conversations for the logged-in user, ordered by most recent message.
 */
export async function getConversations(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user!.id;
    const search = String(req.query.q || '').trim().toLowerCase();

    let rows: any[] = [];
    if (isFallback()) {
      rows = memoryDb.conversations
        .filter((c) => c.user_id === userId)
        .sort((a, b) => String(b.last_message_at || '').localeCompare(String(a.last_message_at || '')));
    } else {
      const pool = await getDbPool();
      if (!pool) return res.status(500).json({ error: 'Database unavailable' });
      const [dbRows]: any = await pool.query(
        'SELECT * FROM conversations WHERE user_id = ? ORDER BY last_message_at DESC, id DESC',
        [userId]
      );
      rows = dbRows || [];
    }

    if (search) {
      rows = rows.filter(
        (c) =>
          String(c.customer_phone || '').toLowerCase().includes(search) ||
          String(c.customer_name || '').toLowerCase().includes(search) ||
          String(c.last_message_preview || '').toLowerCase().includes(search)
      );
    }

    const enriched = rows.map((c) => ({
      ...c,
      window_open: isWindowOpen(c.last_customer_message_at)
    }));

    return res.json({ conversations: enriched });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to load conversations' });
  }
}

/**
 * GET /api/chats/:id/messages
 * Fetch message timeline for a specific conversation.
 */
export async function getConversationMessages(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user!.id;
    const convId = Number(req.params.id);
    const conv = await getOwnedConversation(userId, convId);
    if (!conv) return res.status(404).json({ error: 'Conversation not found' });

    let messages: any[] = [];
    if (isFallback()) {
      messages = memoryDb.messages
        .filter((m) => m.conversation_id === convId && m.user_id === userId)
        .sort((a, b) => a.timestamp_ms - b.timestamp_ms);
    } else {
      const pool = await getDbPool();
      if (!pool) return res.status(500).json({ error: 'Database unavailable' });
      const [rows]: any = await pool.query(
        'SELECT * FROM messages WHERE conversation_id = ? AND user_id = ? ORDER BY timestamp_ms ASC, id ASC',
        [convId, userId]
      );
      messages = rows || [];
    }

    return res.json({
      conversation: { ...conv, window_open: isWindowOpen(conv.last_customer_message_at) },
      messages
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to load messages' });
  }
}

/**
 * POST /api/chats/:id/read
 * Reset unread counter for a conversation.
 */
export async function markConversationRead(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user!.id;
    const convId = Number(req.params.id);

    if (isFallback()) {
      const conv = memoryDb.conversations.find((c) => c.id === convId && c.user_id === userId);
      if (conv) conv.unread_count = 0;
      return res.json({ success: true });
    }

    const pool = await getDbPool();
    if (!pool) return res.status(500).json({ error: 'Database unavailable' });
    await pool.query(
      'UPDATE conversations SET unread_count = 0 WHERE id = ? AND user_id = ?',
      [convId, userId]
    );
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to mark conversation read' });
  }
}

/**
 * POST /api/chats/start
 * Start or open a conversation by phone number.
 */
export async function startConversation(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user!.id;
    const { phone, name } = req.body;
    if (!phone) return res.status(400).json({ error: 'Phone number is required' });

    const metaCfg = await getMetaConfig(userId);
    if (!metaCfg) {
      return res.status(400).json({ error: 'Please connect your WhatsApp Business number first.' });
    }

    const normalized = normalizePhone(phone);
    if (normalized.length < 7) {
      return res.status(400).json({ error: 'Invalid phone number format' });
    }

    const nowIso = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const conv = await upsertConversation({
      userId,
      phoneNumberId: metaCfg.phone_number_id,
      customerPhone: normalized,
      customerName: name || null,
      lastMessagePreview: 'New conversation',
      lastMessageType: 'text',
      messageIsoTime: nowIso,
      isInboundCustomer: false,
      incrementUnread: false
    });

    emitToUser(userId, 'chat:conversation', { conversation: conv });
    return res.json({ conversation: conv });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to start conversation' });
  }
}

/**
 * POST /api/chats/:id/messages
 * Send a free-form text message from the Website Live Inbox.
 */
export async function sendChatText(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user!.id;
    const convId = Number(req.params.id);
    const text = String(req.body.text || '').trim();
    if (!text) return res.status(400).json({ error: 'Message text is required' });

    const conv = await getOwnedConversation(userId, convId);
    if (!conv) return res.status(404).json({ error: 'Conversation not found' });

    const metaCfg = await getMetaConfig(userId);
    if (!metaCfg) return res.status(400).json({ error: 'WhatsApp Business account not connected' });

    const result = await sendTextMessage(metaCfg.phone_number_id, metaCfg.access_token, conv.customer_phone, text);
    if (!result.success) {
      return res.status(400).json({ error: result.error || 'Failed to send message via Meta Cloud API' });
    }

    const recorded = await recordChatMessage({
      userId,
      phoneNumberId: metaCfg.phone_number_id,
      customerPhone: conv.customer_phone,
      metaMessageId: result.messageId || null,
      direction: 'outbound',
      source: 'web_inbox',
      messageType: 'text',
      body: text,
      status: 'sent',
      timestampMs: Date.now()
    });

    return res.json({ success: true, ...recorded });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to send text message' });
  }
}

/**
 * POST /api/chats/:id/media
 * Upload a file from the Website Live Inbox to Meta CDN and send it to the customer.
 */
export async function sendChatMedia(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user!.id;
    const convId = Number(req.params.id);
    const file = (req as any).file as Express.Multer.File | undefined;
    const caption = String(req.body?.caption || '').trim();

    if (!file) return res.status(400).json({ error: 'Media file is required' });

    const conv = await getOwnedConversation(userId, convId);
    if (!conv) return res.status(404).json({ error: 'Conversation not found' });

    const metaCfg = await getMetaConfig(userId);
    if (!metaCfg) return res.status(400).json({ error: 'WhatsApp Business account not connected' });

    const mime = file.mimetype || 'application/octet-stream';
    const mediaType: 'image' | 'video' | 'document' = mime.startsWith('image/')
      ? 'image'
      : mime.startsWith('video/')
      ? 'video'
      : 'document';

    const base64 = file.buffer.toString('base64');
    const uploadRes = await uploadMediaToMeta(
      metaCfg.phone_number_id,
      metaCfg.access_token,
      base64,
      file.originalname,
      mime
    );
    if (!uploadRes.id) {
      return res.status(400).json({ error: uploadRes.error || 'Failed to upload media to Meta' });
    }

    const sendRes = await sendMediaMessage(
      metaCfg.phone_number_id,
      metaCfg.access_token,
      conv.customer_phone,
      mediaType,
      uploadRes.id,
      caption || undefined,
      file.originalname
    );
    if (!sendRes.success) {
      return res.status(400).json({ error: sendRes.error || 'Failed to send media message' });
    }

    const recorded = await recordChatMessage({
      userId,
      phoneNumberId: metaCfg.phone_number_id,
      customerPhone: conv.customer_phone,
      metaMessageId: sendRes.messageId || null,
      direction: 'outbound',
      source: 'web_inbox',
      messageType: mediaType,
      body: caption || `[${file.originalname}]`,
      mediaId: uploadRes.id,
      mediaMime: mime,
      mediaFilename: file.originalname,
      status: 'sent',
      timestampMs: Date.now()
    });

    return res.json({ success: true, ...recorded });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to send media message' });
  }
}

/**
 * POST /api/chats/:id/template
 * Send an approved Meta Template message (works even when the 24-hour window is closed).
 */
export async function sendChatTemplate(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user!.id;
    const convId = Number(req.params.id);
    const { template_name, language_code, components, preview_text } = req.body;
    if (!template_name) return res.status(400).json({ error: 'template_name is required' });

    const conv = await getOwnedConversation(userId, convId);
    if (!conv) return res.status(404).json({ error: 'Conversation not found' });

    const metaCfg = await getMetaConfig(userId);
    if (!metaCfg) return res.status(400).json({ error: 'WhatsApp Business account not connected' });

    const sendRes = await sendTemplateMessage(
      metaCfg.phone_number_id,
      metaCfg.access_token,
      conv.customer_phone,
      template_name,
      language_code || 'en',
      components || []
    );
    if (!sendRes.success) {
      return res.status(400).json({ error: sendRes.error || 'Failed to send template message' });
    }

    const recorded = await recordChatMessage({
      userId,
      phoneNumberId: metaCfg.phone_number_id,
      customerPhone: conv.customer_phone,
      metaMessageId: sendRes.messageId || null,
      direction: 'outbound',
      source: 'web_inbox',
      messageType: 'template',
      body: preview_text || `[Template: ${template_name}]`,
      status: 'sent',
      timestampMs: Date.now()
    });

    return res.json({ success: true, ...recorded });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to send template message' });
  }
}

/**
 * GET /api/chats/media/:mediaId
 * Securely proxy inbound/outbound Meta media downloads without exposing the access token.
 */
export async function proxyChatMedia(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user!.id;
    const mediaId = req.params.mediaId;
    if (!mediaId) return res.status(400).json({ error: 'mediaId is required' });

    const metaCfg = await getMetaConfig(userId);
    if (!metaCfg) return res.status(400).json({ error: 'WhatsApp Business account not connected' });

    const media = await downloadMetaMedia(mediaId, metaCfg.access_token);
    if (!media) return res.status(404).json({ error: 'Media not found or expired on Meta CDN' });

    res.setHeader('Content-Type', media.mimeType);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return res.send(media.buffer);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Failed to fetch media' });
  }
}
