import { getDbPool, isFallback, fallbackDb } from '../db/connection';
import { ModeRegistry } from '../providers/ModeRegistry';
import { getCachedLicense } from '../services/phoneHome.service';
import { handleSendFailure } from '../services/failover.service';

export interface BulkSendItem {
  to: string;
  name?: string;
  message?: string;
  caption?: string;
  variables?: Record<string, string>;
}

export interface BulkSendJob {
  campaignName?: string;
  userId: number;
  sessionId: number;
  providerSessionId?: string;
  mode: string;
  messageType?: 'text' | 'photo' | 'video' | 'document';
  mediaPayload?: string;      // Base64 or URL
  mediaFilename?: string;     // for documents
  defaultCaption?: string;
  delayMs?: number;
  items: BulkSendItem[];
}

// Variable interpolator: replaces {{name}}, {{phone}}, {{var}}, etc.
function interpolateText(template: string, item: BulkSendItem): string {
  if (!template) return '';
  let result = template;
  result = result.replace(/\{\{name\}\}/gi, item.name || '');
  result = result.replace(/\{\{phone\}\}/gi, item.to || '');
  result = result.replace(/\{name\}/gi, item.name || '');
  result = result.replace(/\{phone\}/gi, item.to || '');

  if (item.variables && typeof item.variables === 'object') {
    for (const [k, v] of Object.entries(item.variables)) {
      const regex = new RegExp(`\\{\\{${k}\\}\\}`, 'gi');
      result = result.replace(regex, String(v || ''));
    }
  }
  return result;
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export async function processBulkSendJob(job: BulkSendJob): Promise<{
  total: number;
  sent: number;
  failed: number;
  errors: string[];
  campaignId?: number;
}> {
  const {
    campaignName = `Campaign-${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
    userId,
    sessionId,
    providerSessionId,
    mode,
    messageType = 'text',
    mediaPayload,
    mediaFilename,
    defaultCaption,
    delayMs = 1500,
    items
  } = job;

  let sentCount = 0;
  let failedCount = 0;
  const errors: string[] = [];

  const provider = ModeRegistry.get(mode);
  const sessionKey = providerSessionId || `session-${sessionId}`;

  // 1. Create Campaign Record
  let campaignId: number | undefined;
  if (isFallback()) {
    campaignId = fallbackDb.campaigns.length + 1;
    fallbackDb.campaigns.push({
      id: campaignId,
      user_id: userId,
      name: campaignName,
      message_type: messageType,
      media_url: mediaPayload ? mediaPayload.slice(0, 100) : null,
      media_filename: mediaFilename || null,
      caption: defaultCaption || null,
      total_recipients: items.length,
      sent_count: 0,
      failed_count: 0,
      mode_used: mode,
      status: 'processing',
      created_at: new Date().toISOString()
    });
  } else {
    const pool = await getDbPool();
    if (pool) {
      const [res]: any = await pool.query(
        `INSERT INTO campaigns 
         (user_id, name, message_type, media_url, media_filename, caption, total_recipients, sent_count, failed_count, mode_used, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 'processing')`,
        [userId, campaignName, messageType, mediaPayload ? mediaPayload.slice(0, 500) : null, mediaFilename || null, defaultCaption || null, items.length, mode]
      );
      campaignId = res.insertId;
    }
  }

  // 2. Iterate and Dispatch Each Item
  for (let i = 0; i < items.length; i++) {
    const item = items[i];

    // Optional inter-message delay (anti-ban throttle)
    if (i > 0 && delayMs > 0) {
      await sleep(delayMs);
    }

    // ─── Atomic Quota & Validity Expiry Check ───────────
    let userQuotaOk = false;
    let quotaFailReason = 'Allocated SMS quota limit reached. Please contact your administrator to recharge.';

    if (isFallback()) {
      const user = fallbackDb.users.find(u => u.id === userId);
      if (user && user.status === 'active') {
        if (user.expires_at && new Date(user.expires_at).getTime() < Date.now()) {
          quotaFailReason = `Plan validity expired on ${new Date(user.expires_at).toLocaleDateString()}. Please contact your admin to extend validity.`;
        } else if (user.sms_quota_used < user.sms_quota_allocated) {
          userQuotaOk = true;
        }
      }
    } else {
      const pool = await getDbPool();
      if (pool) {
        const conn = await pool.getConnection();
        try {
          await conn.beginTransaction();
          const [uRows]: any = await conn.query(
            'SELECT status, sms_quota_allocated, sms_quota_used, expires_at FROM users WHERE id = ? FOR UPDATE',
            [userId]
          );
          const user = uRows[0];
          if (user && user.status === 'active') {
            if (user.expires_at && new Date(user.expires_at).getTime() < Date.now()) {
              quotaFailReason = `Plan validity expired on ${new Date(user.expires_at).toLocaleDateString()}. Please contact your admin to extend validity.`;
            } else if (user.sms_quota_used < user.sms_quota_allocated) {
              userQuotaOk = true;
            }
          }
          await conn.commit();
        } catch (e) {
          await conn.rollback();
        } finally {
          conn.release();
        }
      }
    }

    if (!userQuotaOk) {
      failedCount++;
      errors.push(quotaFailReason);
      logMessage(sessionId, userId, item.to, messageType, 'failed', mode, quotaFailReason);
      continue;
    }

    // ─── Dispatch Media / Text ───────────────────────────
    try {
      let result: { success: boolean; error?: string } = { success: false };
      const composedMessage = item.message ? interpolateText(item.message, item) : interpolateText(defaultCaption || '', item);

      if (messageType === 'text') {
        result = await provider.sendMessage(sessionKey, item.to, composedMessage || 'Hello!');
      } else if (messageType === 'photo') {
        if (!mediaPayload) throw new Error('Missing photo payload');
        result = await provider.sendPhoto(sessionKey, item.to, mediaPayload, composedMessage);
      } else if (messageType === 'video') {
        if (!mediaPayload) throw new Error('Missing video payload');
        result = await provider.sendVideo(sessionKey, item.to, mediaPayload, composedMessage);
      } else if (messageType === 'document') {
        if (!mediaPayload) throw new Error('Missing document payload');
        result = await provider.sendDocument(sessionKey, item.to, mediaPayload, mediaFilename || 'document.pdf', composedMessage);
      }

      if (result.success) {
        sentCount++;
        incrementUserQuota(userId);
        logMessage(sessionId, userId, item.to, messageType, 'sent', mode, null);
      } else {
        failedCount++;
        const rawErr = result.error || 'Failed sending message via provider';
        const errMsg = typeof rawErr === 'object' ? JSON.stringify(rawErr) : String(rawErr);
        errors.push(errMsg);
        logMessage(sessionId, userId, item.to, messageType, 'failed', mode, errMsg);
        await handleSendFailure(sessionId);
      }
    } catch (err: any) {
      failedCount++;
      const rawErr = err.message || err;
      const errMsg = typeof rawErr === 'object' ? JSON.stringify(rawErr) : String(rawErr);
      errors.push(errMsg);
      logMessage(sessionId, userId, item.to, messageType, 'failed', mode, errMsg);
      await handleSendFailure(sessionId);
    }
  }

  // 3. Update Campaign Status
  if (campaignId) {
    const finalStatus = failedCount === items.length ? 'failed' : 'completed';
    if (isFallback()) {
      const camp = fallbackDb.campaigns.find(c => c.id === campaignId);
      if (camp) {
        camp.sent_count = sentCount;
        camp.failed_count = failedCount;
        camp.status = finalStatus;
      }
    } else {
      const pool = await getDbPool();
      if (pool) {
        await pool.query(
          'UPDATE campaigns SET sent_count = ?, failed_count = ?, status = ? WHERE id = ?',
          [sentCount, failedCount, finalStatus, campaignId]
        );
      }
    }
  }

  return { total: items.length, sent: sentCount, failed: failedCount, errors, campaignId };
}

function incrementUserQuota(userId: number) {
  if (isFallback()) {
    const u = fallbackDb.users.find(usr => usr.id === userId);
    if (u) u.sms_quota_used = (u.sms_quota_used || 0) + 1;
  } else {
    getDbPool().then(pool => {
      if (pool) {
        pool.query('UPDATE users SET sms_quota_used = sms_quota_used + 1 WHERE id = ?', [userId]);
      }
    });
  }
}

function logMessage(
  sessionId: number,
  userId: number,
  toNumber: string,
  messageType: string,
  status: string,
  modeUsed: string,
  errorReason: string | null
) {
  const record = {
    id: isFallback() ? fallbackDb.messages_log.length + 1 : undefined,
    session_id: sessionId,
    user_id: userId,
    to_number: toNumber,
    message_type: messageType,
    status,
    mode_used: modeUsed,
    error_reason: errorReason,
    sent_at: new Date().toISOString()
  };

  if (isFallback()) {
    fallbackDb.messages_log.push(record);
  } else {
    getDbPool().then(pool => {
      if (pool) {
        pool.query(
          `INSERT INTO messages_log (session_id, user_id, to_number, message_type, status, mode_used, error_reason)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [sessionId, userId, toNumber, messageType, status, modeUsed, errorReason]
        );
      }
    });
  }
}
