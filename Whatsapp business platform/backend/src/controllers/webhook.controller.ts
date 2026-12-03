import { Request, Response } from 'express';
import { getDbPool, isFallback } from '../db/connection';
import {
  extractMetaMessageContent,
  findUserByPhoneNumberId,
  recordChatMessage,
  updateChatMessageStatus
} from '../services/chat.service';
import { emitToUser } from '../services/socket.service';

const VERIFY_TOKEN = process.env.WEBHOOK_VERIFY_TOKEN || 'wa_cloud_webhook_verify_token_2026';

/**
 * Meta Webhook Challenge Verification (GET /webhook)
 */
export function verifyWebhook(req: Request, res: Response) {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    console.log('[Webhook] Meta Webhook verification handshake SUCCESSFUL!');
    return res.status(200).send(challenge);
  }

  console.warn('[Webhook] Meta Webhook verification failed. Token mismatch.');
  return res.sendStatus(403);
}

/**
 * Parse Meta timestamp (Unix seconds string or number) into epoch milliseconds.
 */
function toTimestampMs(rawTs: any): number {
  const num = Number(rawTs);
  if (!Number.isFinite(num) || num <= 0) return Date.now();
  return num < 10_000_000_000 ? num * 1000 : num;
}

/**
 * Meta Webhook Event Receiver (POST /webhook)
 * Handles delivery statuses, incoming customer messages, and Coexistence events (smb_message_echoes, history).
 */
export async function handleWebhook(req: Request, res: Response) {
  try {
    const body = req.body;
    if (body?.object !== 'whatsapp_business_account') {
      return res.sendStatus(404);
    }

    // Respond 200 OK immediately to Meta (within 3-5s requirement) while processing async
    res.status(200).send('EVENT_RECEIVED');

    const entries = body.entry || [];
    for (const entry of entries) {
      const changes = entry.changes || [];
      for (const change of changes) {
        const field = change.field;
        const value = change.value;
        const phoneNumberId = value?.metadata?.phone_number_id;

        // 1. Delivery Status Updates (Sent, Delivered, Read, Failed)
        if (value?.statuses) {
          for (const statusObj of value.statuses) {
            const metaMsgId = statusObj.id;
            const deliveryStatus = statusObj.status;
            const errMsg = statusObj.errors?.[0]?.message || statusObj.errors?.[0]?.title;

            if (metaMsgId && deliveryStatus) {
              // Update campaign_logs if this was a campaign message
              try {
                if (!isFallback()) {
                  const pool = await getDbPool();
                  if (pool) {
                    await pool.query(
                      'UPDATE campaign_logs SET message_status = ? WHERE meta_message_id = ?',
                      [deliveryStatus, metaMsgId]
                    );
                  }
                }
              } catch (dbErr: any) {
                console.warn('[Webhook] Failed to update campaign_logs status:', dbErr.message);
              }

              // Update live chat message status & push Socket.IO event
              await updateChatMessageStatus(metaMsgId, deliveryStatus, errMsg);
            }
          }
        }

        const userId = await findUserByPhoneNumberId(phoneNumberId);
        if (!userId || !phoneNumberId) continue;

        // 2. Inbound Customer Messages
        if (field === 'messages' && value?.messages) {
          const contactName = value.contacts?.[0]?.profile?.name || null;
          for (const msg of value.messages) {
            const parsed = extractMetaMessageContent(msg);
            await recordChatMessage({
              userId,
              phoneNumberId,
              customerPhone: msg.from,
              customerName: contactName,
              metaMessageId: msg.id,
              direction: 'inbound',
              source: 'customer',
              messageType: parsed.messageType,
              body: parsed.body,
              mediaId: parsed.mediaId,
              mediaMime: parsed.mediaMime,
              mediaFilename: parsed.mediaFilename,
              status: 'received',
              timestampMs: toTimestampMs(msg.timestamp)
            });
          }
        }

        // 3. Coexistence Echoes (Messages sent natively from Mobile WhatsApp Business App)
        if (field === 'smb_message_echoes') {
          const echoList = value?.message_echoes || value?.messages || [];
          for (const echoMsg of echoList) {
            const toPhone = echoMsg.to || echoMsg.recipient_id;
            if (!toPhone) continue;
            const parsed = extractMetaMessageContent(echoMsg);
            await recordChatMessage({
              userId,
              phoneNumberId,
              customerPhone: toPhone,
              metaMessageId: echoMsg.id,
              direction: 'outbound',
              source: 'mobile_app',
              messageType: parsed.messageType,
              body: parsed.body,
              mediaId: parsed.mediaId,
              mediaMime: parsed.mediaMime,
              mediaFilename: parsed.mediaFilename,
              status: 'sent',
              timestampMs: toTimestampMs(echoMsg.timestamp)
            });
          }
        }

        // 4. Coexistence Historical Chat Sync (up to 6 months of 1:1 chats)
        if (field === 'history') {
          const historyChunks = Array.isArray(value?.history) ? value.history : [value];
          let importedCount = 0;

          for (const chunk of historyChunks) {
            const threads = chunk?.threads || [];
            for (const thread of threads) {
              const customerPhone = thread.id || thread.wa_id || thread.phone_number;
              if (!customerPhone) continue;

              const threadMsgs = thread.messages || [];
              for (const hMsg of threadMsgs) {
                const isOutbound = Boolean(hMsg.from_me) || (hMsg.to && !hMsg.from);
                const parsed = extractMetaMessageContent(hMsg);
                await recordChatMessage({
                  userId,
                  phoneNumberId,
                  customerPhone,
                  metaMessageId: hMsg.id,
                  direction: isOutbound ? 'outbound' : 'inbound',
                  source: 'history_sync',
                  messageType: parsed.messageType,
                  body: parsed.body,
                  mediaId: parsed.mediaId,
                  mediaMime: parsed.mediaMime,
                  mediaFilename: parsed.mediaFilename,
                  status: hMsg.history_context?.status || (isOutbound ? 'sent' : 'received'),
                  timestampMs: toTimestampMs(hMsg.timestamp),
                  emitRealtime: false
                });
                importedCount++;
              }
            }
          }

          if (importedCount > 0) {
            console.log(`[Webhook Coexistence History] Synced ${importedCount} historical messages for user ${userId}`);
            emitToUser(userId, 'chat:history_synced', { importedCount });
          }
        }
      }
    }
  } catch (err: any) {
    console.error('[Webhook] Error handling webhook event:', err.message);
    if (!res.headersSent) {
      return res.sendStatus(500);
    }
  }
}
