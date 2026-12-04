import { getDbPool, isFallback, memoryDb } from '../db/connection';
import { isLicenseOperational, deductSmsQuota, getActiveLicense, performPhoneHomeCheck } from './phoneHome.service';
import { recordChatMessage } from './chat.service';
import {
  MetaConfig,
  sendTextMessage,
  sendMediaMessage,
  sendTemplateMessage,
  uploadMediaToMeta
} from './metaCloudApi.service';

export interface CampaignRecipient {
  to: string;
  name?: string;
  variables?: string[];
}

export interface DispatchCampaignParams {
  userId: number;
  campaignName: string;
  messageType: 'text' | 'media' | 'template';
  metaConfig: MetaConfig;
  recipients: CampaignRecipient[];
  textMessage?: string;
  mediaType?: 'image' | 'document' | 'video';
  mediaPayload?: string;
  mediaFilename?: string;
  mediaCaption?: string;
  templateName?: string;
  templateLanguage?: string;
  templateComponents?: any[];
  delayMs?: number;
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export async function processCampaignJob(params: DispatchCampaignParams): Promise<{
  campaignId: number;
  total: number;
  sent: number;
  failed: number;
  errors: string[];
}> {
  const {
    userId,
    campaignName,
    messageType,
    metaConfig,
    recipients,
    textMessage,
    mediaType = 'image',
    mediaPayload,
    mediaFilename,
    mediaCaption,
    templateName,
    templateLanguage = 'en',
    templateComponents = [],
    delayMs = 200
  } = params;

  // 1. Initial License & Quota Check
  const licenseCheck = isLicenseOperational(userId);
  if (!licenseCheck.ok) {
    throw new Error(licenseCheck.reason || 'License validation failed. Cannot dispatch campaign.');
  }

  const { phone_number_id, access_token } = metaConfig;
  let sentCount = 0;
  let failedCount = 0;
  const errors: string[] = [];
  let campaignId = 0;

  // 2. Create Campaign Record in DB
  try {
    if (isFallback()) {
      campaignId = memoryDb.campaigns.length + 1;
      memoryDb.campaigns.push({
        id: campaignId,
        user_id: userId,
        name: campaignName,
        message_type: messageType,
        template_name: templateName || null,
        total_recipients: recipients.length,
        sent_count: 0,
        failed_count: 0,
        status: 'processing',
        created_at: new Date().toISOString()
      });
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [res]: any = await pool.query(
          `INSERT INTO campaigns 
           (user_id, name, message_type, template_name, total_recipients, sent_count, failed_count, status)
           VALUES (?, ?, ?, ?, ?, 0, 0, 'processing')`,
          [userId, campaignName, messageType, templateName || null, recipients.length]
        );
        campaignId = res.insertId;
      }
    }
  } catch (err: any) {
    console.error('[CampaignQueue] Failed to create campaign row:', err.message);
  }

  // 3. Pre-upload Media to Meta CDN if media is attached (One-time batch upload)
  let preUploadedMediaId: string | undefined = undefined;
  if ((messageType === 'media' || messageType === 'template') && mediaPayload) {
    if (!mediaPayload.startsWith('http://') && !mediaPayload.startsWith('https://')) {
      const mime = (mediaFilename && mediaFilename.toLowerCase().endsWith('.pdf')) || mediaPayload.includes('pdf')
        ? 'application/pdf'
        : 'image/jpeg';

      console.log('[CampaignQueue] Pre-uploading media to Meta Cloud CDN for batch dispatch...');
      const uploadRes = await uploadMediaToMeta(
        phone_number_id,
        access_token,
        mediaPayload,
        mediaFilename || 'attachment.pdf',
        mime
      );

      if (uploadRes.id) {
        preUploadedMediaId = uploadRes.id;
        console.log(`[CampaignQueue] Media pre-uploaded successfully! Meta Media ID: ${preUploadedMediaId}`);
      } else {
        throw new Error(`Failed to upload media attachment to WhatsApp Cloud API: ${uploadRes.error}`);
      }
    }
  }

  // 4. Iterate over recipients and dispatch
  for (let i = 0; i < recipients.length; i++) {
    const item = recipients[i];

    // Throttle delay between messages
    if (i > 0 && delayMs > 0) {
      await sleep(delayMs);
    }

    // Dynamic runtime license & quota check
    const currentLicense = isLicenseOperational(userId);
    if (!currentLicense.ok) {
      errors.push(`Stopped dispatching after ${sentCount} sent: ${currentLicense.reason}`);
      break;
    }

    let sendResult: { success: boolean; messageId?: string; error?: string } = { success: false };
    let renderedBody = '';

    try {
      if (messageType === 'text') {
        const customText = (textMessage || '').replace(/\{\{name\}\}/gi, item.name || 'Customer');
        renderedBody = customText;
        sendResult = await sendTextMessage(phone_number_id, access_token, item.to, customText);
      } else if (messageType === 'media') {
        const mediaSource = preUploadedMediaId || mediaPayload || '';
        const customCaption = (mediaCaption || '').replace(/\{\{name\}\}/gi, item.name || 'Customer');
        renderedBody = customCaption || `[${mediaType.toUpperCase()}: ${mediaFilename || 'Attachment'}]`;
        sendResult = await sendMediaMessage(
          phone_number_id,
          access_token,
          item.to,
          mediaType,
          mediaSource,
          customCaption,
          mediaFilename
        );
      } else if (messageType === 'template') {
        // Build dynamic components with recipient variables
        const compiledComponents = JSON.parse(JSON.stringify(templateComponents || []));

        // If Header Media was pre-uploaded, inject its media ID
        if (preUploadedMediaId) {
          const headerComp = compiledComponents.find((c: any) => c.type === 'header');
          if (headerComp && headerComp.parameters?.[0]) {
            headerComp.parameters[0].image = { id: preUploadedMediaId };
            headerComp.parameters[0].document = { id: preUploadedMediaId, filename: mediaFilename || 'Document.pdf' };
          }
        }

        // Body variable substitution
        if (item.variables && item.variables.length > 0) {
          let bodyComp = compiledComponents.find((c: any) => c.type === 'body');
          if (!bodyComp) {
            bodyComp = { type: 'body', parameters: [] };
            compiledComponents.push(bodyComp);
          }
          bodyComp.parameters = item.variables.map(v => ({ type: 'text', text: String(v) }));
        }

        const varSummary = item.variables && item.variables.length > 0 ? ` (${item.variables.join(', ')})` : '';
        renderedBody = `[Template: ${templateName || ''}]${varSummary}`;

        sendResult = await sendTemplateMessage(
          phone_number_id,
          access_token,
          item.to,
          templateName || '',
          templateLanguage,
          compiledComponents
        );
      }
    } catch (err: any) {
      sendResult = { success: false, error: err.message };
    }

    // 5. Record Result
    if (sendResult.success) {
      sentCount++;
      await deductSmsQuota(1, userId);

      // Log in campaign_logs with full message content & recipient name
      try {
        if (!isFallback()) {
          const pool = await getDbPool();
          if (pool && campaignId) {
            await pool.query(
              `INSERT INTO campaign_logs (campaign_id, recipient_phone, recipient_name, message_body, message_status, meta_message_id)
               VALUES (?, ?, ?, ?, 'sent', ?)`,
              [campaignId, item.to, item.name || null, renderedBody, sendResult.messageId || null]
            );
          }
        }
      } catch (logErr: any) {
        console.error('[CampaignQueue] Error logging sent message:', logErr.message);
      }

      // Also sync into Live Inbox conversation history
      recordChatMessage({
        userId,
        phoneNumberId: phone_number_id,
        customerPhone: item.to,
        customerName: item.name || null,
        metaMessageId: sendResult.messageId || null,
        direction: 'outbound',
        source: 'campaign',
        messageType: messageType,
        body: renderedBody,
        status: 'sent',
        timestampMs: Date.now()
      }).catch(() => {});
    } else {
      failedCount++;
      const errMsg = sendResult.error || 'Unknown dispatch error';
      if (!errors.includes(errMsg)) errors.push(errMsg);

      // Log failure in DB
      try {
        if (!isFallback()) {
          const pool = await getDbPool();
          if (pool && campaignId) {
            await pool.query(
              `INSERT INTO campaign_logs (campaign_id, recipient_phone, recipient_name, message_body, message_status, error_message)
               VALUES (?, ?, ?, ?, 'failed', ?)`,
              [campaignId, item.to, item.name || null, renderedBody, errMsg]
            );
          }
        }
      } catch (logErr: any) {
        console.error('[CampaignQueue] Error logging failed message:', logErr.message);
      }
    }
  }

  // 6. Update Campaign Status
  try {
    if (isFallback()) {
      const camp = memoryDb.campaigns.find(c => c.id === campaignId);
      if (camp) {
        camp.sent_count = sentCount;
        camp.failed_count = failedCount;
        camp.status = 'completed';
      }
    } else {
      const pool = await getDbPool();
      if (pool && campaignId) {
        await pool.query(
          `UPDATE campaigns SET sent_count = ?, failed_count = ?, status = 'completed' WHERE id = ?`,
          [sentCount, failedCount, campaignId]
        );
      }
    }
  } catch (campErr: any) {
    console.error('[CampaignQueue] Failed to update campaign final status:', campErr.message);
  }

  // 7. Instantly Sync SMS Usage to Super Admin
  if (sentCount > 0) {
    try {
      await performPhoneHomeCheck(undefined, undefined, userId);
      console.log(`[CampaignQueue] Real-time Super Admin sync completed: ${sentCount} SMS reported.`);
    } catch (syncErr: any) {
      console.warn('[CampaignQueue] Real-time Super Admin sync error:', syncErr.message);
    }
  }

  return {
    campaignId,
    total: recipients.length,
    sent: sentCount,
    failed: failedCount,
    errors
  };
}

