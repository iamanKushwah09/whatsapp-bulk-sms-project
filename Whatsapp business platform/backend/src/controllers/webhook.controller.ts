import { Request, Response } from 'express';
import { getDbPool, isFallback } from '../db/connection';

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
 * Meta Webhook Event Receiver (POST /webhook)
 * Handles delivery statuses, incoming customer messages, and Coexistence events (smb_message_echoes, history)
 */
export async function handleWebhook(req: Request, res: Response) {
  try {
    const body = req.body;

    if (body.object === 'whatsapp_business_account') {
      const entries = body.entry || [];
      for (const entry of entries) {
        const changes = entry.changes || [];
        for (const change of changes) {
          const field = change.field;
          const value = change.value;

          // 1. Delivery Status Updates (Sent, Delivered, Read, Failed)
          if (value?.statuses) {
            for (const statusObj of value.statuses) {
              const metaMsgId = statusObj.id;
              const deliveryStatus = statusObj.status; // 'sent' | 'delivered' | 'read' | 'failed'

              if (metaMsgId && deliveryStatus) {
                try {
                  if (!isFallback()) {
                    const pool = await getDbPool();
                    if (pool) {
                      await pool.query(
                        `UPDATE campaign_logs 
                         SET message_status = ? 
                         WHERE meta_message_id = ?`,
                        [deliveryStatus, metaMsgId]
                      );
                    }
                  }
                } catch (dbErr: any) {
                  console.warn('[Webhook] Failed to update message status:', dbErr.message);
                }
              }
            }
          }

          // 2. Inbound Customer Messages
          if (field === 'messages' && value?.messages) {
            for (const msg of value.messages) {
              const fromPhone = msg.from;
              const textBody = msg.text?.body || `[${msg.type || 'Media'}]`;
              console.log(`[Webhook Inbound Message] From: ${fromPhone} | Body: ${textBody}`);
            }
          }

          // 3. Coexistence Echoes (Messages sent natively from Mobile WhatsApp Business App)
          if (field === 'smb_message_echoes' && value?.messages) {
            for (const echoMsg of value.messages) {
              const toPhone = echoMsg.to || echoMsg.recipient_id;
              const textBody = echoMsg.text?.body || `[${echoMsg.type || 'Media'}]`;
              console.log(`[Webhook Coexistence Echo] Sent from Mobile WhatsApp Business App to: ${toPhone} | Body: ${textBody}`);
            }
          }

          // 4. Coexistence Historical Chat Sync
          if (field === 'history') {
            console.log('[Webhook Coexistence History Sync] Historical chat synchronization payload received');
          }
        }
      }
      return res.status(200).send('EVENT_RECEIVED');
    }

    return res.sendStatus(404);
  } catch (err: any) {
    console.error('[Webhook] Error handling webhook event:', err.message);
    return res.sendStatus(500);
  }
}

