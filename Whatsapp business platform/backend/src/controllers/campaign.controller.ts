import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { getDbPool, isFallback, memoryDb } from '../db/connection';
import { getMetaConfig, formatRecipientNumber } from '../services/metaCloudApi.service';
import { processCampaignJob } from '../services/campaignQueue.service';
import { isLicenseOperational } from '../services/phoneHome.service';

export async function dispatchCampaign(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    // 1. Verify User's License Status
    const licenseCheck = isLicenseOperational(user.id);
    if (!licenseCheck.ok) {
      return res.status(403).json({ error: licenseCheck.reason, license_locked: true });
    }

    // 2. Fetch User Meta Cloud API Config
    const metaConfig = await getMetaConfig(user.id);
    if (!metaConfig || metaConfig.status !== 'connected') {
      return res.status(400).json({
        error: 'WhatsApp Business API is not connected. Please enter and verify your Phone Number ID and Access Token first.'
      });
    }

    const {
      campaign_name,
      message_type = 'text', // 'text' | 'media' | 'template'
      target_source = 'direct', // 'group' | 'direct'
      group_id,
      recipients, // Array<{ to, name?, variables? }>
      text_message,
      media_type,
      media_payload,
      media_filename,
      media_caption,
      template_name,
      template_language = 'en',
      template_components,
      delay_ms = 200
    } = req.body;

    let targetItems: Array<{ to: string; name?: string; variables?: string[] }> = [];

    // 3. Resolve Recipients
    if (target_source === 'group') {
      const gId = Number(group_id);
      if (!gId) return res.status(400).json({ error: 'Please select a valid contact group' });

      if (isFallback()) {
        const groupContacts = memoryDb.contacts.filter(c => c.user_id === user.id && c.group_id === gId);
        targetItems = groupContacts.map(c => ({
          to: c.phone_number,
          name: c.name || 'Customer'
        }));
      } else {
        const pool = await getDbPool();
        if (pool) {
          const [rows]: any = await pool.query(
            'SELECT name, phone_number FROM contacts WHERE user_id = ? AND group_id = ?',
            [user.id, gId]
          );
          targetItems = rows.map((r: any) => ({
            to: r.phone_number,
            name: r.name || 'Customer'
          }));
        }
      }

      if (targetItems.length === 0) {
        return res.status(400).json({ error: 'The selected contact group has 0 contacts. Please add contacts first.' });
      }
    } else if (Array.isArray(recipients) && recipients.length > 0) {
      targetItems = recipients
        .map(r => ({
          to: formatRecipientNumber(r.to || r.phone || r.number || ''),
          name: r.name || 'Customer',
          variables: r.variables || []
        }))
        .filter(r => r.to.length >= 7);

      if (targetItems.length === 0) {
        return res.status(400).json({ error: 'No valid phone numbers found in recipient list' });
      }
    } else {
      return res.status(400).json({ error: 'Either a contact group or recipient list is required' });
    }

    // 4. Dispatch Campaign via Queue Processor
    const summary = await processCampaignJob({
      userId: user.id,
      campaignName: campaign_name || `Campaign-${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
      messageType: message_type,
      metaConfig,
      recipients: targetItems,
      textMessage: text_message,
      mediaType: media_type,
      mediaPayload: media_payload,
      mediaFilename: media_filename,
      mediaCaption: media_caption,
      templateName: template_name,
      templateLanguage: template_language,
      templateComponents: template_components,
      delayMs: Number(delay_ms) >= 50 ? Number(delay_ms) : 200
    });

    return res.json({
      success: true,
      message: `Campaign completed: ${summary.sent} sent successfully, ${summary.failed} failed.`,
      summary
    });
  } catch (error: any) {
    console.error('dispatchCampaign error:', error);
    return res.status(500).json({ error: error.message || 'Failed to dispatch campaign' });
  }
}

export async function getCampaigns(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    let campaigns: any[] = [];
    let stats = {
      total_campaigns: 0,
      total_recipients: 0,
      total_sent: 0,
      total_failed: 0
    };

    if (isFallback()) {
      campaigns = memoryDb.campaigns.filter(c => c.user_id === user.id).slice(-100).reverse();
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [rows]: any = await pool.query(
          'SELECT * FROM campaigns WHERE user_id = ? ORDER BY id DESC LIMIT 100',
          [user.id]
        );
        campaigns = rows;

        const [sRows]: any = await pool.query(`
          SELECT 
            COUNT(*) as total_campaigns,
            COALESCE(SUM(total_recipients), 0) as total_recipients,
            COALESCE(SUM(sent_count), 0) as total_sent,
            COALESCE(SUM(failed_count), 0) as total_failed
          FROM campaigns
          WHERE user_id = ?
        `, [user.id]);

        if (sRows && sRows.length > 0) {
          stats = {
            total_campaigns: Number(sRows[0].total_campaigns) || 0,
            total_recipients: Number(sRows[0].total_recipients) || 0,
            total_sent: Number(sRows[0].total_sent) || 0,
            total_failed: Number(sRows[0].total_failed) || 0
          };
        }
      }
    }

    return res.json({ campaigns, stats });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to fetch campaigns' });
  }
}

export async function getCampaignLogs(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const campaignId = req.params.id ? Number(req.params.id) : (req.query.campaign_id ? Number(req.query.campaign_id) : null);
    const search = req.query.search ? String(req.query.search).trim() : null;
    const status = req.query.status ? String(req.query.status).trim() : null;
    const limit = Number(req.query.limit) > 0 ? Number(req.query.limit) : 250;

    const pool = await getDbPool();
    if (!pool || isFallback()) {
      return res.json({ logs: [] });
    }

    let query = `
      SELECT 
        l.id,
        l.campaign_id,
        c.name as campaign_name,
        c.template_name,
        c.message_type,
        l.recipient_phone,
        l.recipient_name,
        l.message_body,
        l.message_status,
        l.meta_message_id,
        l.error_message,
        l.sent_at
      FROM campaign_logs l
      JOIN campaigns c ON l.campaign_id = c.id
      WHERE c.user_id = ?
    `;
    const params: any[] = [user.id];

    if (campaignId) {
      query += ' AND l.campaign_id = ?';
      params.push(campaignId);
    }

    if (status && status !== 'all') {
      query += ' AND l.message_status = ?';
      params.push(status);
    }

    if (search) {
      query += ' AND (l.recipient_phone LIKE ? OR l.recipient_name LIKE ? OR l.message_body LIKE ? OR c.name LIKE ? OR l.meta_message_id LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }

    query += ' ORDER BY l.id DESC LIMIT ?';
    params.push(limit);

    const [rows]: any = await pool.query(query, params);

    return res.json({ logs: rows });
  } catch (error: any) {
    console.error('getCampaignLogs error:', error);
    return res.status(500).json({ error: error.message || 'Failed to fetch logs' });
  }
}

export async function deleteCampaign(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const campaignId = Number(req.params.id);
    if (!campaignId) return res.status(400).json({ error: 'Invalid campaign ID' });

    const pool = await getDbPool();
    if (pool && !isFallback()) {
      await pool.query('DELETE FROM campaign_logs WHERE campaign_id = ?', [campaignId]);
      await pool.query('DELETE FROM campaigns WHERE id = ? AND user_id = ?', [campaignId, user.id]);
    }

    return res.json({ success: true, message: 'Campaign and associated logs deleted' });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to delete campaign' });
  }
}

