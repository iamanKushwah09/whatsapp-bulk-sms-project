import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { getDbPool, isFallback, memoryDb } from '../db/connection';
import { configManager } from '../config/configManager';
import {
  getMetaConfig,
  verifyMetaCredentials,
  registerPhoneNumber,
  exchangeEmbeddedSignupCode,
  fetchMetaTemplates,
  createMetaTemplate,
  deleteMetaTemplate,
  getSampleMediaHeaderHandle,
  checkMarketingMessagesEligibility,
  getAccountHealth
} from '../services/metaCloudApi.service';

export async function getConfig(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const config = await getMetaConfig(user.id);

    if (!config) {
      return res.json({ config: null });
    }

    // Mask access token for security
    const masked = config.access_token && config.access_token.length > 10
      ? config.access_token.substring(0, 7) + '...' + config.access_token.substring(config.access_token.length - 4)
      : '********';

    return res.json({
      config: {
        id: config.id,
        phone_number_id: config.phone_number_id,
        waba_id: config.waba_id,
        sender_number: config.sender_number,
        verified_name: config.verified_name,
        status: config.status,
        masked_token: masked
      }
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to fetch Meta configuration' });
  }
}

export async function saveConfig(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const { phone_number_id, access_token, waba_id, sender_number } = req.body;

    if (!phone_number_id || !access_token) {
      return res.status(400).json({ error: 'phone_number_id and access_token are required' });
    }

    const cleanPhoneId = String(phone_number_id).trim();
    const cleanToken = String(access_token).trim();
    const cleanWaba = waba_id ? String(waba_id).trim() : null;
    const cleanSender = sender_number ? String(sender_number).trim() : null;

    // 1. Verify with Meta Graph API
    const verifyResult = await verifyMetaCredentials(cleanPhoneId, cleanToken);
    if (!verifyResult.valid) {
      return res.status(400).json({
        error: `Meta Verification Failed: ${verifyResult.error || 'Invalid credentials'}`
      });
    }

    // 1b. Ensure Phone Number is registered on Cloud API (prevents #133010)
    await registerPhoneNumber(cleanPhoneId, cleanToken, req.body?.pin);

    const verifiedName = verifyResult.verified_name || cleanSender || 'Verified WhatsApp Business';

    // 2. Persist to DB
    if (isFallback()) {
      let existing = memoryDb.meta_configs.find(c => c.user_id === user.id);
      if (!existing) {
        existing = {
          id: memoryDb.meta_configs.length + 1,
          user_id: user.id,
          phone_number_id: cleanPhoneId,
          access_token: cleanToken,
          waba_id: cleanWaba,
          sender_number: cleanSender,
          verified_name: verifiedName,
          status: 'connected',
          updated_at: new Date().toISOString()
        };
        memoryDb.meta_configs.push(existing);
      } else {
        existing.phone_number_id = cleanPhoneId;
        existing.access_token = cleanToken;
        existing.waba_id = cleanWaba;
        existing.sender_number = cleanSender;
        existing.verified_name = verifiedName;
        existing.status = 'connected';
      }
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [existing]: any = await pool.query('SELECT id FROM meta_configs WHERE user_id = ?', [user.id]);
        if (existing.length > 0) {
          await pool.query(
            `UPDATE meta_configs 
             SET phone_number_id = ?, access_token = ?, waba_id = ?, sender_number = ?, verified_name = ?, status = 'connected'
             WHERE user_id = ?`,
            [cleanPhoneId, cleanToken, cleanWaba, cleanSender, verifiedName, user.id]
          );
        } else {
          await pool.query(
            `INSERT INTO meta_configs (user_id, phone_number_id, access_token, waba_id, sender_number, verified_name, status)
             VALUES (?, ?, ?, ?, ?, ?, 'connected')`,
            [user.id, cleanPhoneId, cleanToken, cleanWaba, cleanSender, verifiedName]
          );
        }
      }
    }

    return res.json({
      success: true,
      message: 'Meta WhatsApp Cloud API successfully connected & verified!',
      verified_name: verifiedName,
      phone_number_id: cleanPhoneId
    });
  } catch (error: any) {
    console.error('saveConfig error:', error);
    return res.status(500).json({ error: error.message || 'Failed to save Meta configuration' });
  }
}

export async function registerConnectedPhone(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const config = await getMetaConfig(user.id);
    if (!config) {
      return res.status(400).json({ error: 'No connected WhatsApp Business configuration found.' });
    }

    const result = await registerPhoneNumber(config.phone_number_id, config.access_token, req.body?.pin);
    if (!result.success) {
      return res.status(400).json({ error: result.error || 'Phone registration failed' });
    }

    return res.json({ success: true, message: 'Phone number registered on Meta Cloud API!' });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to register phone number' });
  }
}

/**
 * Get Public Parameters needed for Meta 1-Click Embedded Signup Popup
 */
export async function getEmbeddedConfig(req: AuthenticatedRequest, res: Response) {
  try {
    const cfg = configManager.getConfig();
    const appId = (cfg.META_APP_ID || process.env.META_APP_ID || '').trim();
    const configId = (cfg.META_CONFIG_ID || process.env.META_CONFIG_ID || '').trim();
    const version = (cfg.WA_BUSINESS_VERSION || 'v21.0').trim();

    return res.json({
      configured: Boolean(appId && configId),
      app_id: appId,
      config_id: configId,
      version
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to get embedded config' });
  }
}

/**
 * Exchange 1-Click Embedded Signup Code & Auto-Connect Account
 */
export async function embeddedExchange(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const { code, waba_id, phone_number_id } = req.body;

    if (!code) {
      return res.status(400).json({ error: 'OAuth authorization code from Meta Embedded Signup is required' });
    }

    console.log(`[MetaController] Exchanging Embedded Signup code for user ${user.id}...`);
    const details = await exchangeEmbeddedSignupCode(code, waba_id, phone_number_id, user.id);

    // Persist to DB
    if (isFallback()) {
      let existing = memoryDb.meta_configs.find(c => c.user_id === user.id);
      if (!existing) {
        existing = {
          id: memoryDb.meta_configs.length + 1,
          user_id: user.id,
          phone_number_id: details.phone_number_id,
          access_token: details.access_token,
          waba_id: details.waba_id,
          sender_number: details.sender_number,
          verified_name: details.verified_name,
          status: 'connected',
          updated_at: new Date().toISOString()
        };
        memoryDb.meta_configs.push(existing);
      } else {
        existing.phone_number_id = details.phone_number_id;
        existing.access_token = details.access_token;
        existing.waba_id = details.waba_id;
        existing.sender_number = details.sender_number;
        existing.verified_name = details.verified_name;
        existing.status = 'connected';
      }
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [existing]: any = await pool.query('SELECT id FROM meta_configs WHERE user_id = ?', [user.id]);
        if (existing.length > 0) {
          await pool.query(
            `UPDATE meta_configs 
             SET phone_number_id = ?, access_token = ?, waba_id = ?, sender_number = ?, verified_name = ?, status = 'connected'
             WHERE user_id = ?`,
            [details.phone_number_id, details.access_token, details.waba_id, details.sender_number, details.verified_name, user.id]
          );
        } else {
          await pool.query(
            `INSERT INTO meta_configs (user_id, phone_number_id, access_token, waba_id, sender_number, verified_name, status)
             VALUES (?, ?, ?, ?, ?, ?, 'connected')`,
            [user.id, details.phone_number_id, details.access_token, details.waba_id, details.sender_number, details.verified_name]
          );
        }
      }
    }

    console.log(`[MetaController] User ${user.id} successfully connected via Meta Embedded Signup: Phone ID ${details.phone_number_id}, WABA ${details.waba_id}`);

    return res.json({
      success: true,
      message: 'WhatsApp Business successfully connected and verified via Meta Embedded Signup!',
      details: {
        verified_name: details.verified_name,
        sender_number: details.sender_number,
        phone_number_id: details.phone_number_id,
        waba_id: details.waba_id
      }
    });
  } catch (error: any) {
    console.error('[MetaController] embeddedExchange error:', error.message);
    return res.status(400).json({ error: error.message || 'Meta Embedded Signup connection failed' });
  }
}

export async function disconnectConfig(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    if (isFallback()) {
      memoryDb.meta_configs = memoryDb.meta_configs.filter(c => c.user_id !== user.id);
    } else {
      const pool = await getDbPool();
      if (pool) {
        await pool.query("DELETE FROM meta_configs WHERE user_id = ?", [user.id]);
      }
    }

    return res.json({ success: true, message: 'Meta Cloud API disconnected.' });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to disconnect Meta configuration' });
  }
}

export async function getTemplates(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const config = await getMetaConfig(user.id);
    if (!config || !config.waba_id || !config.access_token) {
      return res.status(400).json({
        error: 'WhatsApp Business Account ID (WABA ID) and Access Token are required to fetch templates.'
      });
    }

    const statusFilter = req.query.status === 'all' ? 'all' : 'approved';
    const result = await fetchMetaTemplates(config.waba_id, config.access_token, statusFilter);
    if (result.error) {
      return res.status(400).json({ error: result.error });
    }

    return res.json({ templates: result.templates });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to fetch templates' });
  }
}

export async function createTemplate(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const config = await getMetaConfig(user.id);
    if (!config || !config.waba_id || !config.access_token) {
      return res.status(400).json({
        error: 'WhatsApp Business Account ID (WABA ID) and Access Token are required to create templates.'
      });
    }

    const {
      name,
      category = 'MARKETING',
      language = 'en_US',
      header_type = 'NONE',
      header_text,
      header_examples,
      sample_file_base64,
      sample_file_name,
      sample_file_mime,
      body_text,
      body_examples,
      footer_text,
      buttons
    } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Template name is required.' });
    }

    if (!body_text || !body_text.trim()) {
      return res.status(400).json({ error: 'Template body text is required.' });
    }

    const cleanName = name.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    const components: any[] = [];

    // 1. Header Component
    if (header_type === 'TEXT' && header_text) {
      const headerComp: any = {
        type: 'HEADER',
        format: 'TEXT',
        text: header_text.trim()
      };
      const textMatches = header_text.match(/\{\{\d+\}\}/g);
      if (textMatches && textMatches.length > 0) {
        headerComp.example = {
          header_text: Array.isArray(header_examples) && header_examples.length > 0 ? header_examples : ['Update']
        };
      }
      components.push(headerComp);
    } else if (header_type === 'IMAGE' || header_type === 'DOCUMENT' || header_type === 'VIDEO') {
      try {
        console.log(`[MetaTemplate] Generating official sample header_handle for ${header_type}...`);
        let customBuffer: Buffer | undefined = undefined;
        if (sample_file_base64 && typeof sample_file_base64 === 'string') {
          const rawBase64 = sample_file_base64.includes('base64,')
            ? sample_file_base64.split('base64,')[1]
            : sample_file_base64;
          customBuffer = Buffer.from(rawBase64, 'base64');
          console.log(`[MetaTemplate] Using user-uploaded sample file: ${sample_file_name || 'custom'} (${customBuffer.length} bytes)`);
        }

        const headerHandle = await getSampleMediaHeaderHandle(
          config.access_token,
          header_type,
          customBuffer,
          sample_file_mime
        );
        components.push({
          type: 'HEADER',
          format: header_type,
          example: {
            header_handle: [headerHandle]
          }
        });
        console.log(`[MetaTemplate] Successfully attached header_handle for ${header_type}`);
      } catch (handleErr: any) {
        console.error(`[MetaTemplate] Failed to generate ${header_type} sample handle:`, handleErr.message);
        return res.status(400).json({
          error: `Failed to prepare sample ${header_type} attachment for Meta approval: ${handleErr.message}`
        });
      }
    }

    // 2. Body Component
    let cleanedBody = body_text.trim();
    // Meta requires that variables cannot be the very first or last characters of body text
    if (cleanedBody.startsWith('{{')) {
      cleanedBody = 'Hi ' + cleanedBody;
    }
    if (cleanedBody.endsWith('}}')) {
      cleanedBody = cleanedBody + ' Thank you.';
    }

    const bodyComp: any = {
      type: 'BODY',
      text: cleanedBody
    };

    const varMatches = cleanedBody.match(/\{\{\d+\}\}/g);
    if (varMatches && varMatches.length > 0) {
      const sampleVals: string[] = [];
      const count = new Set(varMatches).size;
      for (let i = 0; i < count; i++) {
        sampleVals.push(body_examples?.[i] || `Sample${i + 1}`);
      }
      bodyComp.example = {
        body_text: [sampleVals]
      };
    }
    components.push(bodyComp);

    // 3. Footer Component
    if (footer_text && footer_text.trim()) {
      components.push({
        type: 'FOOTER',
        text: footer_text.trim()
      });
    }

    // 4. Buttons Component
    if (Array.isArray(buttons) && buttons.length > 0) {
      const validButtons = buttons
        .map((b: any) => {
          if (b.type === 'QUICK_REPLY') {
            return { type: 'QUICK_REPLY', text: b.text };
          } else if (b.type === 'URL') {
            return { type: 'URL', text: b.text, url: b.url };
          } else if (b.type === 'PHONE_NUMBER') {
            return { type: 'PHONE_NUMBER', text: b.text, phone_number: b.phone_number };
          }
          return null;
        })
        .filter(Boolean);

      if (validButtons.length > 0) {
        components.push({
          type: 'BUTTONS',
          buttons: validButtons
        });
      }
    }

    const payload = {
      name: cleanName,
      category,
      language: language || 'en_US',
      components
    };

    const result = await createMetaTemplate(config.waba_id, config.access_token, payload);
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }

    return res.json({
      success: true,
      message: `Template '${cleanName}' submitted to Meta successfully! Status: ${result.status}`,
      template: {
        id: result.id,
        name: cleanName,
        status: result.status,
        category,
        language
      }
    });
  } catch (error: any) {
    console.error('createTemplate error:', error);
    return res.status(500).json({ error: error.message || 'Failed to submit template to Meta' });
  }
}

export async function deleteTemplate(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const config = await getMetaConfig(user.id);
    if (!config || !config.waba_id || !config.access_token) {
      return res.status(400).json({
        error: 'WhatsApp Business Account ID (WABA ID) and Access Token are required.'
      });
    }

    const templateName = req.params.name;
    const templateId = req.query.hsm_id ? String(req.query.hsm_id) : undefined;
    if (!templateName) {
      return res.status(400).json({ error: 'Template name is required.' });
    }

    const result = await deleteMetaTemplate(config.waba_id, config.access_token, templateName, templateId);
    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }

    return res.json({ success: true, message: `Template '${templateName}' deleted successfully from Meta.` });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to delete template' });
  }
}

export async function getEligibility(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const config = await getMetaConfig(user.id);
    if (!config || !config.waba_id || !config.access_token) {
      return res.json({ is_eligible: false, is_onboarded: false });
    }

    const result = await checkMarketingMessagesEligibility(config.waba_id, config.access_token);
    return res.json(result);
  } catch (error: any) {
    return res.json({ is_eligible: false, is_onboarded: false, error: error.message });
  }
}

export async function getAccountHealthStatus(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const health = await getAccountHealth(user.id);
    return res.json(health);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to fetch account health' });
  }
}

