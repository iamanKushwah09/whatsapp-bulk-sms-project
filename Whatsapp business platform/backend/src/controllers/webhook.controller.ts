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
 */
export async function handleWebhook(req: Request, res: Response) {
  try {
    const body = req.body;

    if (body.object === 'whatsapp_business_account') {
      const entries = body.entry || [];
      for (const entry of entries) {
        const changes = entry.changes || [];
        for (const change of changes) {
          const value = change.value;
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
                } catch (dbErr) {}
              }
            }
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

