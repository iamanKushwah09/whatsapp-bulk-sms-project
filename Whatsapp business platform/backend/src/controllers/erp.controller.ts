import { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { getDbPool, isFallback, memoryDb } from '../db/connection';
import { isLicenseOperational, deductSmsQuota, getActiveLicense } from '../services/phoneHome.service';
import { configManager } from '../config/configManager';
import {
  formatRecipientNumber,
  sendTextMessage,
  sendMediaMessage,
  uploadMediaToMeta,
  sendTemplateMessage
} from '../services/metaCloudApi.service';
import { recordChatMessage } from '../services/chat.service';

/**
 * Helper to fetch connected Meta Configuration
 */
async function getConnectedMetaConfig(userId?: number) {
  try {
    if (isFallback()) {
      return memoryDb.meta_configs.find(c => c.status === 'connected') || null;
    }

    const pool = await getDbPool();
    if (!pool) return null;

    if (userId) {
      const [userRows]: any = await pool.query(
        'SELECT * FROM meta_configs WHERE user_id = ? AND status = ? ORDER BY id DESC LIMIT 1',
        [userId, 'connected']
      );
      if (userRows && userRows.length > 0) return userRows[0];
    }

    const [rows]: any = await pool.query(
      'SELECT * FROM meta_configs WHERE status = ? ORDER BY id DESC LIMIT 1',
      ['connected']
    );
    return rows && rows.length > 0 ? rows[0] : null;
  } catch (err: any) {
    console.error('[ERPController] Failed to query Meta config:', err.message);
    return null;
  }
}

/**
 * Helper to log ERP dispatched message into campaigns history
 */
async function logErpMessage(params: {
  userId: number;
  recipient: string;
  message: string;
  mediaName?: string;
  templateName?: string;
  status: 'sent' | 'failed';
  metaMessageId?: string;
  error?: string;
}) {
  try {
    const { userId, recipient, message, mediaName, templateName, status, metaMessageId, error } = params;
    const campaignName = templateName
      ? `ERP [${templateName}]: ${recipient}`
      : `ERP Message: ${recipient}`;
    const msgType = templateName ? 'template' : (mediaName ? 'document' : 'text');

    if (isFallback()) {
      const cId = memoryDb.campaigns.length + 1;
      memoryDb.campaigns.push({
        id: cId,
        user_id: userId,
        name: campaignName,
        message_type: msgType,
        template_name: templateName || null,
        total_recipients: 1,
        sent_count: status === 'sent' ? 1 : 0,
        failed_count: status === 'failed' ? 1 : 0,
        status: 'completed',
        created_at: new Date()
      });
      memoryDb.campaign_logs.push({
        id: memoryDb.campaign_logs.length + 1,
        campaign_id: cId,
        recipient_phone: recipient,
        message_status: status,
        meta_message_id: metaMessageId || null,
        error_message: error || null,
        sent_at: new Date()
      });
      return;
    }

    const pool = await getDbPool();
    if (!pool) return;

    const [campRes]: any = await pool.query(
      `INSERT INTO campaigns 
       (user_id, name, message_type, template_name, total_recipients, sent_count, failed_count, status) 
       VALUES (?, ?, ?, ?, 1, ?, ?, 'completed')`,
      [
        userId,
        campaignName,
        msgType,
        templateName || null,
        status === 'sent' ? 1 : 0,
        status === 'failed' ? 1 : 0
      ]
    );

    const campaignId = campRes.insertId;

    await pool.query(
      `INSERT INTO campaign_logs 
       (campaign_id, recipient_phone, message_status, meta_message_id, error_message) 
       VALUES (?, ?, ?, ?, ?)`,
      [campaignId, recipient, status, metaMessageId || null, error || null]
    );
  } catch (logErr: any) {
    console.warn('[ERPController] Failed to log ERP message in DB:', logErr.message);
  }
}

/**
 * Clean and resolve Windows and Unix local file paths
 */
function resolveLocalFilePath(rawPath: string): string | null {
  if (!rawPath) return null;
  let clean = rawPath.trim();
  // Strip leading @ (curl syntax: @"/path")
  if (clean.startsWith('@')) {
    clean = clean.substring(1).trim();
  }
  // Strip surrounding quotes
  clean = clean.replace(/^["']|["']$/g, '').trim();

  // Handle Windows drive letter with leading slash e.g. /C:/Users/... -> C:/Users/...
  if (/^\/[a-zA-Z]:/.test(clean)) {
    clean = clean.substring(1);
  }

  // Normalize separators
  const resolved = path.normalize(clean);
  if (fs.existsSync(resolved)) {
    return resolved;
  }
  if (fs.existsSync(clean)) {
    return clean;
  }
  return null;
}

/**
 * Handle LogicReminder, Busy, Tally & MessageRider WhatsApp API Dispatch
 * Supports:
 * - GET/POST /business
 * - GET/POST /whatsappbusiness
 * - GET/POST /whatsappbusniess (handles curl typo)
 * - GET/POST /MessageRider
 * - GET/POST /send-sms
 */
export async function handleMessageRider(req: Request, res: Response) {
  try {
    const wantsJson =
      req.query.format === 'json' ||
      req.body?.format === 'json' ||
      (req.headers.accept && req.headers.accept.includes('application/json'));

    // 1. Extract recipient number (supports any casing and naming convention)
    const receiverMobileNo = String(
      req.query.receiverMobileNo ||
      req.body?.receiverMobileNo ||
      req.query.receiver_mobile_no ||
      req.body?.receiver_mobile_no ||
      req.query.recipient ||
      req.body?.recipient ||
      req.query.mobile ||
      req.body?.mobile ||
      req.query.to ||
      req.body?.to ||
      req.query.phone ||
      req.body?.phone ||
      req.query.SID ||
      req.body?.SID ||
      ''
    ).trim();

    // Check if this is a TEST CONNECTION ping from LogicReminder / ERP
    if (!receiverMobileNo) {
      const metaConfig = await getConnectedMetaConfig();
      if (metaConfig && metaConfig.phone_number_id && metaConfig.access_token) {
        return wantsJson
          ? res.status(200).json({ status: 'SUCCESS', message: 'LogicReminder / ERP API Connection Verified' })
          : res.status(200).send('SUCCESS: Connection Verified - WhatsApp Cloud API is Ready');
      }
      return wantsJson
        ? res.status(200).json({ status: 'SUCCESS', message: 'API Server is listening (Connect Meta API in UI)' })
        : res.status(200).send('SUCCESS: API Server is listening');
    }

    const message = String(
      req.query.message ||
      req.body?.message ||
      req.query.Message ||
      req.body?.Message ||
      req.query.msg ||
      req.body?.msg ||
      req.query.text ||
      req.body?.text ||
      ''
    ).trim();

    let templateName = String(
      req.query.templateName ||
      req.body?.templateName ||
      req.query.template ||
      req.body?.template ||
      ''
    ).trim();

    // Fallback to configured default template if not specified
    if (!templateName) {
      templateName = configManager.getConfig().DEFAULT_TEMPLATE || '';
    }

    // Resolve user ID for audit log & dashboard tracking
    let effectiveUserId = 1;
    const reqUsername = String(
      req.query.username ||
      req.body?.username ||
      req.query.user ||
      req.body?.user ||
      ''
    ).trim();

    if (reqUsername) {
      try {
        const pool = await getDbPool();
        if (pool && !isFallback()) {
          const [uRows]: any = await pool.query('SELECT id FROM users WHERE email = ? LIMIT 1', [reqUsername]);
          if (uRows && uRows.length > 0) {
            effectiveUserId = uRows[0].id;
          }
        }
      } catch (uErr) {}
    }

    // 2. Extract file attachment (multipart upload OR local disk path OR download url)
    let uploadedFile: Express.Multer.File | undefined = undefined;
    if (req.files && Array.isArray(req.files) && req.files.length > 0) {
      uploadedFile = req.files[0];
    } else if (req.file) {
      uploadedFile = req.file;
    }

    const rawFilePath = String(
      req.query.UploadFile ||
      req.body?.UploadFile ||
      req.query.uploadFile ||
      req.body?.uploadFile ||
      req.query.upload_file ||
      req.body?.upload_file ||
      req.query.file ||
      req.body?.file ||
      req.query.mediaUrl ||
      req.body?.mediaUrl ||
      ''
    ).trim();

    const resolvedFilePath = resolveLocalFilePath(rawFilePath);

    if (!message && !uploadedFile && !resolvedFilePath && !rawFilePath && !templateName) {
      const err = 'message or file attachment (UploadFile) is required';
      return wantsJson ? res.status(400).json({ status: 'ERROR', error: err }) : res.status(400).send(`ERROR: ${err}`);
    }

    // 3. Verify License Quota & Status
    const licenseCheck = isLicenseOperational();
    if (!licenseCheck.ok) {
      const err = `System License check failed: ${licenseCheck.reason || 'inactive'}. Cannot dispatch message.`;
      return wantsJson ? res.status(403).json({ status: 'ERROR', error: err }) : res.status(403).send(`ERROR: ${err}`);
    }

    const activeLic = getActiveLicense();
    if (activeLic && activeLic.sms_quota_total > 0 && activeLic.sms_quota_used >= activeLic.sms_quota_total) {
      const err = `SMS Quota Exhausted (${activeLic.sms_quota_used}/${activeLic.sms_quota_total}). Please renew license.`;
      return wantsJson ? res.status(403).json({ status: 'ERROR', error: err }) : res.status(403).send(`ERROR: ${err}`);
    }

    // 4. Retrieve Connected Meta WhatsApp Cloud API credentials
    const metaConfig = await getConnectedMetaConfig();
    if (!metaConfig || !metaConfig.phone_number_id || !metaConfig.access_token) {
      const err = 'Meta WhatsApp Cloud API credentials not connected. Please connect via UI dashboard.';
      return wantsJson ? res.status(400).json({ status: 'ERROR', error: err }) : res.status(400).send(`ERROR: ${err}`);
    }

    const cleanTo = formatRecipientNumber(receiverMobileNo);
    let sendResult: { success: boolean; messageId?: string; error?: string } = { success: false };
    let mediaFilenameSent = '';

    // 5. Build and Dispatch Message
    // Check if Template is requested (or default template)
    if (templateName) {
      // Determine language
      const lang = String(
        req.query.language ||
        req.body?.language ||
        (templateName.toLowerCase() === 'orderdetails' ? 'en' : 'en_US')
      ).trim();

      const components: any[] = [];

      // 5.1 If a file is uploaded / provided, upload to Meta and add to template HEADER
      let mediaId: string | null = null;
      if (uploadedFile) {
        mediaFilenameSent = uploadedFile.originalname || 'document.pdf';
        const base64Data = uploadedFile.buffer.toString('base64');
        const uploadRes = await uploadMediaToMeta(
          metaConfig.phone_number_id,
          metaConfig.access_token,
          base64Data,
          mediaFilenameSent,
          uploadedFile.mimetype || 'application/pdf'
        );
        if (uploadRes.id) {
          mediaId = uploadRes.id;
        } else {
          sendResult = { success: false, error: uploadRes.error || 'Failed to upload media to Meta Cloud API' };
        }
      } else if (resolvedFilePath) {
        try {
          const fileBuf = fs.readFileSync(resolvedFilePath);
          const base64Data = fileBuf.toString('base64');
          mediaFilenameSent = path.basename(resolvedFilePath) || 'document.pdf';
          const ext = path.extname(resolvedFilePath).toLowerCase();
          const mimeType = ext === '.pdf' ? 'application/pdf' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.png' ? 'image/png' : 'application/octet-stream';
          const uploadRes = await uploadMediaToMeta(
            metaConfig.phone_number_id,
            metaConfig.access_token,
            base64Data,
            mediaFilenameSent,
            mimeType
          );
          if (uploadRes.id) {
            mediaId = uploadRes.id;
          } else {
            sendResult = { success: false, error: uploadRes.error || 'Failed to upload local file to Meta' };
          }
        } catch (readErr: any) {
          sendResult = { success: false, error: `Failed to read local file: ${readErr.message}` };
        }
      }

      if (mediaId) {
        components.push({
          type: 'header',
          parameters: [
            {
              type: 'document',
              document: {
                id: mediaId,
                filename: mediaFilenameSent
              }
            }
          ]
        });
      }

      // 5.2 Extract Body Parameters
      const bodyParams: string[] = [];
      for (let i = 1; i <= 10; i++) {
        const val = req.body?.[`param${i}`] ?? req.query[`param${i}`] ?? req.body?.[`p${i}`] ?? req.query[`p${i}`];
        if (val !== undefined && val !== null && String(val).trim() !== '') {
          bodyParams.push(String(val).trim());
        }
      }

      // If no explicit param1/param2, check if comma/newline separated in message
      if (bodyParams.length === 0 && message) {
        if (message.includes(',') || message.includes('\n')) {
          const parts = message.split(/[,\n]+/).map(s => s.trim()).filter(Boolean);
          bodyParams.push(...parts);
        } else {
          bodyParams.push(message.trim());
        }
      }

      if (bodyParams.length > 0) {
        components.push({
          type: 'body',
          parameters: bodyParams.map(text => ({ type: 'text', text }))
        });
      }

      if (!sendResult.error) {
        sendResult = await sendTemplateMessage(
          metaConfig.phone_number_id,
          metaConfig.access_token,
          cleanTo,
          templateName,
          lang,
          components
        );
      }
    } else if (uploadedFile) {
      // Case A: Multipart File Uploaded directly by ERP (without template)
      mediaFilenameSent = uploadedFile.originalname || 'document.pdf';
      const base64Data = uploadedFile.buffer.toString('base64');
      const uploadRes = await uploadMediaToMeta(
        metaConfig.phone_number_id,
        metaConfig.access_token,
        base64Data,
        mediaFilenameSent,
        uploadedFile.mimetype || 'application/pdf'
      );

      if (uploadRes.id) {
        sendResult = await sendMediaMessage(
          metaConfig.phone_number_id,
          metaConfig.access_token,
          cleanTo,
          'document',
          uploadRes.id,
          message || undefined,
          mediaFilenameSent
        );
      } else {
        sendResult = { success: false, error: uploadRes.error || 'Failed to upload media to Meta Cloud API' };
      }
    } else if (resolvedFilePath) {
      // Case B: Local disk file path (without template)
      try {
        const fileBuf = fs.readFileSync(resolvedFilePath);
        const base64Data = fileBuf.toString('base64');
        mediaFilenameSent = path.basename(resolvedFilePath) || 'document.pdf';
        const ext = path.extname(resolvedFilePath).toLowerCase();
        const mimeType = ext === '.pdf' ? 'application/pdf' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.png' ? 'image/png' : 'application/octet-stream';

        const uploadRes = await uploadMediaToMeta(
          metaConfig.phone_number_id,
          metaConfig.access_token,
          base64Data,
          mediaFilenameSent,
          mimeType
        );

        if (uploadRes.id) {
          sendResult = await sendMediaMessage(
            metaConfig.phone_number_id,
            metaConfig.access_token,
            cleanTo,
            'document',
            uploadRes.id,
            message || undefined,
            mediaFilenameSent
          );
        } else {
          sendResult = { success: false, error: uploadRes.error || 'Failed to upload local file to Meta' };
        }
      } catch (readErr: any) {
        sendResult = { success: false, error: `Failed to read local file: ${readErr.message}` };
      }
    } else if (rawFilePath.startsWith('http://') || rawFilePath.startsWith('https://')) {
      // Case C: Remote Media URL
      sendResult = await sendMediaMessage(
        metaConfig.phone_number_id,
        metaConfig.access_token,
        cleanTo,
        'document',
        rawFilePath,
        message || undefined,
        'document.pdf'
      );
    } else {
      // Case E: Standard Text Message
      sendResult = await sendTextMessage(
        metaConfig.phone_number_id,
        metaConfig.access_token,
        cleanTo,
        message
      );
    }

    // 6. Handle Result
    const targetUserId = effectiveUserId || metaConfig.user_id || 1;

    if (sendResult.success) {
      // Deduct quota
      await deductSmsQuota(1, metaConfig?.user_id);

      // Log in DB for UI Dashboard audit trail
      await logErpMessage({
        userId: targetUserId,
        recipient: cleanTo,
        message: message || mediaFilenameSent,
        mediaName: mediaFilenameSent || undefined,
        templateName: templateName || undefined,
        status: 'sent',
        metaMessageId: sendResult.messageId
      });

      // Mirror sent ERP/API message into Live Inbox chat history
      try {
        const chatBody = templateName
          ? `[Template: ${templateName}]${message ? ` (${message})` : ''}`
          : (message || (mediaFilenameSent ? `[Document: ${mediaFilenameSent}]` : 'Message sent'));
        await recordChatMessage({
          userId: targetUserId,
          phoneNumberId: metaConfig.phone_number_id,
          customerPhone: cleanTo,
          metaMessageId: sendResult.messageId || null,
          direction: 'outbound',
          source: 'campaign',
          messageType: templateName ? 'template' : (mediaFilenameSent ? 'document' : 'text'),
          body: chatBody,
          mediaFilename: mediaFilenameSent || undefined,
          status: 'sent',
          timestampMs: Date.now()
        });
      } catch (chatErr: any) {
        console.warn('[ERP Dispatch] Failed to mirror message to Live Inbox:', chatErr.message);
      }

      console.log(`[ERP Dispatch] Successfully sent to ${cleanTo} (ID: ${sendResult.messageId}) [Template: ${templateName || 'none'}]`);

      if (wantsJson) {
        return res.status(200).json({
          status: 'SUCCESS',
          response: 'SUCCESS',
          message: 'Message dispatched successfully',
          messageId: sendResult.messageId,
          recipient: cleanTo,
          template: templateName || null
        });
      }

      // Plaintext format required by Busy, LogicReminder and legacy ERPs
      return res.status(200).send(`SUCCESS: Message dispatched successfully. ID: ${sendResult.messageId}`);
    } else {
      console.error(`[ERP Dispatch] Failed to send to ${cleanTo}:`, sendResult.error);

      // Log failure in DB so it immediately appears in UI Dashboard
      await logErpMessage({
        userId: targetUserId,
        recipient: cleanTo,
        message: message || mediaFilenameSent,
        mediaName: mediaFilenameSent || undefined,
        templateName: templateName || undefined,
        status: 'failed',
        error: sendResult.error
      });

      if (wantsJson) {
        return res.status(400).json({
          status: 'ERROR',
          response: 'ERROR',
          error: sendResult.error || 'Failed to dispatch WhatsApp message',
          recipient: cleanTo,
          template: templateName || null,
          details: 'Check that phone number has country code (e.g. 919876543210) and template parameters match the approved template.'
        });
      }

      return res.status(400).send(`ERROR: ${sendResult.error}`);
    }
  } catch (error: any) {
    console.error('[ERP Dispatch] Internal error:', error);
    return res.status(500).send(`ERROR: Internal Server Error - ${error.message}`);
  }
}
