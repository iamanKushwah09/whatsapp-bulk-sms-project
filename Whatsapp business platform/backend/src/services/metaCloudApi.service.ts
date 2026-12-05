import axios from 'axios';
import dotenv from 'dotenv';
import { getDbPool, isFallback, memoryDb } from '../db/connection';
import { configManager } from '../config/configManager';

dotenv.config();

const getGraphUrl = () => `${configManager.getConfig().WA_BUSINESS_URL || 'https://graph.facebook.com'}/${configManager.getConfig().WA_BUSINESS_VERSION || 'v21.0'}`;
const META_GRAPH_URL = configManager.getConfig().WA_BUSINESS_URL || 'https://graph.facebook.com';
const META_GRAPH_VERSION = configManager.getConfig().WA_BUSINESS_VERSION || 'v21.0';

export interface MetaConfig {
  id?: number;
  user_id: number;
  phone_number_id: string;
  access_token: string;
  waba_id?: string;
  sender_number?: string;
  verified_name?: string;
  status: 'connected' | 'disconnected';
}

/**
 * Format phone number to clean digits with configurable country code
 */
export function formatRecipientNumber(to: string): string {
  let clean = String(to || '').replace(/[^\d]/g, '');
  const cfg = configManager.getConfig();
  const defaultCode = (cfg.DEFAULT_COUNTRY_CODE || '91').replace('+', '').trim();
  if (cfg.AUTO_PREFIX_COUNTRY_CODE && clean.length === 10 && !clean.startsWith(defaultCode)) {
    clean = defaultCode + clean;
  }
  return clean;
}

/**
 * Get saved Meta credentials for user
 */
export async function getMetaConfig(userId: number): Promise<MetaConfig | null> {
  try {
    if (isFallback()) {
      return memoryDb.meta_configs.find(c => c.user_id === userId && c.status === 'connected') || null;
    }

    const pool = await getDbPool();
    if (!pool) return null;

    const [rows]: any = await pool.query(
      'SELECT * FROM meta_configs WHERE user_id = ? AND status = ? ORDER BY id DESC LIMIT 1',
      [userId, 'connected']
    );

    if (rows && rows.length > 0) return rows[0];

    return null;
  } catch (error: any) {
    console.error('[MetaAPI] Failed to retrieve Meta credentials:', error.message);
    return null;
  }
}

/**
 * Verify credentials with Meta Graph API
 */
export async function verifyMetaCredentials(phoneNumberId: string, accessToken: string): Promise<{
  valid: boolean;
  verified_name?: string;
  display_phone_number?: string;
  quality_rating?: string;
  error?: string;
}> {
  try {
    const url = `${getGraphUrl()}/${phoneNumberId}`;
    const res = await axios.get(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 10000
    });

    if (res.data && res.data.id) {
      return {
        valid: true,
        verified_name: res.data.verified_name || 'Verified WhatsApp Business',
        display_phone_number: res.data.display_phone_number || '',
        quality_rating: res.data.quality_rating || 'UNKNOWN'
      };
    }

    return { valid: false, error: 'Invalid response from Meta' };
  } catch (error: any) {
    const msg = error.response?.data?.error?.message || error.message;
    return { valid: false, error: msg };
  }
}

/**
 * Exchange Meta Embedded Signup OAuth Code for Access Token and Automatically Discover WABA & Phone ID
 */
export async function exchangeEmbeddedSignupCode(
  code: string,
  explicitWabaId?: string,
  explicitPhoneId?: string,
  userId?: number
): Promise<{
  access_token: string;
  phone_number_id: string;
  waba_id: string;
  sender_number?: string;
  verified_name?: string;
}> {
  const cfg = configManager.getConfig();
  const appId = (cfg.META_APP_ID || process.env.META_APP_ID || '').trim();
  const appSecret = (cfg.META_APP_SECRET || process.env.META_APP_SECRET || '').trim();
  const graphBase = cfg.WA_BUSINESS_URL || 'https://graph.facebook.com';
  const graphVer = cfg.WA_BUSINESS_VERSION || 'v21.0';

  if (!appId || !appSecret) {
    throw new Error('Meta App ID and Meta App Secret must be configured in System Settings or Environment Variables to use 1-Click Embedded Signup.');
  }

  // 1. Exchange OAuth code for User Access Token
  const tokenUrl = `${graphBase}/${graphVer}/oauth/access_token`;
  let shortLivedToken = '';
  try {
    const tokenRes = await axios.get(tokenUrl, {
      params: {
        client_id: appId,
        client_secret: appSecret,
        code: code
      },
      timeout: 15000
    });
    shortLivedToken = tokenRes.data?.access_token;
  } catch (err: any) {
    const msg = err.response?.data?.error?.message || err.message;
    throw new Error(`Failed to exchange Meta code for access token: ${msg}`);
  }

  if (!shortLivedToken) {
    throw new Error('Meta did not return an access token for the provided code.');
  }

  // 2. Exchange for Long-Lived Access Token (60 days)
  let userAccessToken = shortLivedToken;
  try {
    const longTokenRes = await axios.get(tokenUrl, {
      params: {
        grant_type: 'fb_exchange_token',
        client_id: appId,
        client_secret: appSecret,
        fb_exchange_token: shortLivedToken
      },
      timeout: 15000
    });
    if (longTokenRes.data?.access_token) {
      userAccessToken = longTokenRes.data.access_token;
    }
  } catch (longErr: any) {
    console.warn('[MetaAPI] Could not upgrade to long-lived token, continuing with standard token:', longErr.message);
  }

  // 3. Inspect token to discover WABA ID from granular scopes
  let resolvedWabaId = explicitWabaId ? String(explicitWabaId).trim() : '';
  try {
    const debugUrl = `${graphBase}/${graphVer}/debug_token`;
    const debugRes = await axios.get(debugUrl, {
      params: {
        input_token: userAccessToken,
        access_token: `${appId}|${appSecret}`
      },
      timeout: 10000
    });

    const granularScopes = debugRes.data?.data?.granular_scopes || [];
    console.log('[DEBUG Meta] debug_token granular_scopes:', JSON.stringify(granularScopes));
    console.log('[DEBUG Meta] explicit inputs:', { explicitWabaId, explicitPhoneId });
    const waScope = granularScopes.find((s: any) =>
      s.scope === 'whatsapp_business_management' || s.scope === 'whatsapp_business_messaging'
    );
    if (!resolvedWabaId && waScope && Array.isArray(waScope.target_ids) && waScope.target_ids.length > 0) {
      resolvedWabaId = String(waScope.target_ids[0]);
    }
    console.log('[DEBUG Meta] resolvedWabaId:', resolvedWabaId);
  } catch (debugErr: any) {
    console.warn('[MetaAPI] debug_token lookup failed:', debugErr.message);
  }

  // 4. Fallback WABA discovery via /me/businesses or existing stored credentials
  if (!resolvedWabaId) {
    try {
      const bizRes = await axios.get(`${graphBase}/${graphVer}/me/businesses`, {
        headers: { Authorization: `Bearer ${userAccessToken}` },
        timeout: 10000
      });
      const businesses = bizRes.data?.data || [];
      for (const biz of businesses) {
        if (!resolvedWabaId && biz.id) {
          try {
            const ownedRes = await axios.get(`${graphBase}/${graphVer}/${biz.id}/owned_whatsapp_business_accounts`, {
              headers: { Authorization: `Bearer ${userAccessToken}` },
              timeout: 8000
            });
            const ownedWabas = ownedRes.data?.data || [];
            if (ownedWabas.length > 0) {
              resolvedWabaId = String(ownedWabas[0].id);
              break;
            }
          } catch {}
          try {
            const clientRes = await axios.get(`${graphBase}/${graphVer}/${biz.id}/client_whatsapp_business_accounts`, {
              headers: { Authorization: `Bearer ${userAccessToken}` },
              timeout: 8000
            });
            const clientWabas = clientRes.data?.data || [];
            if (clientWabas.length > 0) {
              resolvedWabaId = String(clientWabas[0].id);
              break;
            }
          } catch {}
        }
      }
    } catch (bizErr: any) {
      console.warn('[MetaAPI] /me/businesses query note:', bizErr.message);
    }
  }

  // 4b. Fallback to existing WABA in database if accessible by this token
  if (!resolvedWabaId) {
    try {
      const targetUserId = userId || 2;
      const existingConfig = await getMetaConfig(targetUserId);
      if (existingConfig?.waba_id) {
        try {
          const testRes = await axios.get(`${graphBase}/${graphVer}/${existingConfig.waba_id}/phone_numbers`, {
            headers: { Authorization: `Bearer ${userAccessToken}` },
            timeout: 8000
          });
          if (Array.isArray(testRes.data?.data) && testRes.data.data.length > 0) {
            resolvedWabaId = existingConfig.waba_id;
            console.log('[MetaAPI] Successfully resolved WABA from existing business configuration:', resolvedWabaId);
          }
        } catch {}
      }
    } catch {}
  }

  // 5. Discover Phone Number ID and details from WABA
  let resolvedPhoneId = explicitPhoneId ? String(explicitPhoneId).trim() : '';
  let verifiedName = 'Official WhatsApp Business';
  let senderNumber = '';

  if (resolvedWabaId) {
    try {
      const phoneUrl = `${graphBase}/${graphVer}/${resolvedWabaId}/phone_numbers?fields=id,verified_name,display_phone_number,quality_rating`;
      const phoneRes = await axios.get(phoneUrl, {
        headers: { Authorization: `Bearer ${userAccessToken}` },
        timeout: 10000
      });
      console.log('[DEBUG Meta] phoneRes.data for WABA ' + resolvedWabaId + ':', JSON.stringify(phoneRes.data));
      const phones = phoneRes.data?.data;
      if (Array.isArray(phones) && phones.length > 0) {
        const matched = resolvedPhoneId ? phones.find((p: any) => p.id === resolvedPhoneId) : phones[0];
        const chosen = matched || phones[0];
        resolvedPhoneId = chosen.id;
        if (chosen.verified_name) verifiedName = chosen.verified_name;
        if (chosen.display_phone_number) senderNumber = chosen.display_phone_number;
      }
    } catch (pErr: any) {
      console.warn('[MetaAPI] Phone numbers query error:', pErr.message);
    }
  }

  // 6. Direct phone verification if phone ID is present
  if (resolvedPhoneId) {
    try {
      const v = await verifyMetaCredentials(resolvedPhoneId, userAccessToken);
      if (v.valid) {
        if (v.verified_name) verifiedName = v.verified_name;
        if (v.display_phone_number) senderNumber = v.display_phone_number;
      }
    } catch (vErr: any) {
      console.warn('[MetaAPI] Direct phone check warning:', vErr.message);
    }
  }

  // 6b. Fallback to existing phone number in database if valid with this token
  if (!resolvedPhoneId) {
    try {
      const targetUserId = userId || 2;
      const existingConfig = await getMetaConfig(targetUserId);
      if (existingConfig?.phone_number_id) {
        const v = await verifyMetaCredentials(existingConfig.phone_number_id, userAccessToken);
        if (v.valid) {
          resolvedPhoneId = existingConfig.phone_number_id;
          if (v.verified_name) verifiedName = v.verified_name;
          if (v.display_phone_number) senderNumber = v.display_phone_number;
          if (!resolvedWabaId && existingConfig.waba_id) resolvedWabaId = existingConfig.waba_id;
          console.log('[MetaAPI] Successfully resolved Phone ID from existing configuration:', resolvedPhoneId);
        }
      }
    } catch {}
  }

  if (!resolvedPhoneId) {
    throw new Error('Meta Embedded Signup completed, but could not discover a valid Phone Number ID for the WhatsApp Business Account. Please verify your phone number setup in Meta Business Manager.');
  }

  // 7. Auto-subscribe app to WABA Webhooks for instant real-time message receipts
  if (resolvedWabaId) {
    try {
      const subUrl = `${graphBase}/${graphVer}/${resolvedWabaId}/subscribed_apps`;
      await axios.post(subUrl, {}, {
        headers: { Authorization: `Bearer ${userAccessToken}` },
        timeout: 8000
      });
      console.log(`[MetaAPI] Successfully subscribed app to WABA webhooks: ${resolvedWabaId}`);
    } catch (subErr: any) {
      console.warn('[MetaAPI] Subscribed app note:', subErr.response?.data?.error?.message || subErr.message);
    }
  }

  // 8. Auto-register phone number on Cloud API (prevents #133010 Account not registered)
  await registerPhoneNumber(resolvedPhoneId, userAccessToken);

  return {
    access_token: userAccessToken,
    phone_number_id: resolvedPhoneId,
    waba_id: resolvedWabaId || '',
    sender_number: senderNumber,
    verified_name: verifiedName
  };
}

/**
 * Register a WhatsApp Phone Number on Meta Cloud API (fixes #133010 Account not registered)
 */
export async function registerPhoneNumber(
  phoneNumberId: string,
  accessToken: string,
  pin: string = '123456'
): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanPin = /^\d{6}$/.test(String(pin || '').trim()) ? String(pin).trim() : '123456';
    const url = `${getGraphUrl()}/${phoneNumberId}/register`;
    await axios.post(
      url,
      { messaging_product: 'whatsapp', pin: cleanPin },
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        timeout: 15000
      }
    );
    console.log(`[MetaAPI] Phone Number ${phoneNumberId} registered on Cloud API.`);
    return { success: true };
  } catch (error: any) {
    const msg = error.response?.data?.error?.message || error.message;
    console.warn(`[MetaAPI] Phone register note for ${phoneNumberId}:`, msg);
    return { success: false, error: msg };
  }
}

/**
 * Send Direct Text Message via Meta WhatsApp Cloud API
 */
export async function sendTextMessage(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  text: string
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const cleanTo = formatRecipientNumber(to);
    const url = `${getGraphUrl()}/${phoneNumberId}/messages`;

    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: cleanTo,
      type: 'text',
      text: {
        preview_url: true,
        body: text
      }
    };

    const res = await axios.post(url, payload, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      timeout: 15000
    });

    const msgId = res.data?.messages?.[0]?.id;
    return { success: true, messageId: msgId };
  } catch (error: any) {
    const msg = error.response?.data?.error?.message || error.message;
    return { success: false, error: msg };
  }
}

/**
 * Send Approved WhatsApp Template Message via Meta Cloud API
 */
export async function sendTemplateMessage(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  templateName: string,
  languageCode: string = 'en',
  components: any[] = []
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const cleanTo = formatRecipientNumber(to);
    const url = `${getGraphUrl()}/${phoneNumberId}/messages`;

    const payload: any = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: cleanTo,
      type: 'template',
      template: {
        name: templateName,
        language: { code: languageCode || 'en' }
      }
    };

    if (components && components.length > 0) {
      payload.template.components = components;
    }

    const res = await axios.post(url, payload, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      timeout: 20000
    });

    const msgId = res.data?.messages?.[0]?.id;
    return { success: true, messageId: msgId };
  } catch (error: any) {
    const msg = error.response?.data?.error?.message || error.message;
    return { success: false, error: msg };
  }
}

/**
 * Upload Media (Image / PDF Document) to Meta Cloud CDN
 */
export async function uploadMediaToMeta(
  phoneNumberId: string,
  accessToken: string,
  base64OrUrl: string,
  filename: string,
  mimeType: string
): Promise<{ id?: string; error?: string }> {
  try {
    const FormData = require('form-data');
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');

    let fileBuffer: Buffer;
    if (base64OrUrl.startsWith('data:') && base64OrUrl.includes(';base64,')) {
      const b64Data = base64OrUrl.split(';base64,')[1];
      fileBuffer = Buffer.from(b64Data, 'base64');
    } else if (base64OrUrl.startsWith('http://') || base64OrUrl.startsWith('https://')) {
      const dlRes = await axios.get(base64OrUrl, { responseType: 'arraybuffer' });
      fileBuffer = Buffer.from(dlRes.data);
    } else {
      fileBuffer = Buffer.from(base64OrUrl, 'base64');
    }

    form.append('file', fileBuffer, {
      filename: filename || 'attachment.pdf',
      contentType: mimeType || 'application/pdf'
    });

    const url = `${getGraphUrl()}/${phoneNumberId}/media`;
    const res = await axios.post(url, form, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...form.getHeaders()
      },
      timeout: 30000
    });

    if (res.data && res.data.id) {
      return { id: res.data.id };
    }
    return { error: 'No media ID returned from Meta' };
  } catch (error: any) {
    const msg = error.response?.data?.error?.message || error.message;
    return { error: msg };
  }
}

/**
 * Send Media Message (Image, PDF, Video)
 */
export async function sendMediaMessage(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  mediaType: 'image' | 'document' | 'video',
  mediaUrlOrId: string,
  caption?: string,
  filename?: string
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  try {
    const cleanTo = formatRecipientNumber(to);
    const url = `${getGraphUrl()}/${phoneNumberId}/messages`;

    const mediaObj: any = {};
    if (mediaUrlOrId.startsWith('http://') || mediaUrlOrId.startsWith('https://')) {
      mediaObj.link = mediaUrlOrId;
    } else {
      mediaObj.id = mediaUrlOrId;
    }

    if (caption) mediaObj.caption = caption;
    if (filename && mediaType === 'document') mediaObj.filename = filename;

    const payload: any = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: cleanTo,
      type: mediaType,
      [mediaType]: mediaObj
    };

    const res = await axios.post(url, payload, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      timeout: 25000
    });

    return { success: true, messageId: res.data?.messages?.[0]?.id };
  } catch (error: any) {
    const msg = error.response?.data?.error?.message || error.message;
    return { success: false, error: msg };
  }
}

/**
 * Fetch Approved Message Templates from Meta Graph API
 */
export async function fetchMetaTemplates(
  wabaId: string,
  accessToken: string,
  statusFilter?: 'all' | 'approved'
): Promise<{ templates: any[]; error?: string }> {
  try {
    const url = `${getGraphUrl()}/${wabaId}/message_templates?limit=100`;
    const res = await axios.get(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 15000
    });

    const rawList = res.data?.data || [];
    const templates = statusFilter === 'all'
      ? rawList
      : rawList.filter((t: any) => t.status === 'APPROVED' || t.status === 'ACTIVE');

    return { templates };
  } catch (error: any) {
    const msg = error.response?.data?.error?.message || error.message;
    return { templates: [], error: msg };
  }
}

/**
 * Submit New Template to Meta for Instant/Standard Review & Approval
 */
export async function getSampleMediaHeaderHandle(
  accessToken: string,
  mediaType: 'DOCUMENT' | 'IMAGE' | 'VIDEO',
  customBuffer?: Buffer,
  customMimeType?: string
): Promise<string> {
  // 1. Fetch App ID linked to this Access Token
  const appRes = await axios.get(`${getGraphUrl()}/app`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    timeout: 12000
  });

  const appId = appRes.data?.id;
  if (!appId) {
    throw new Error('Could not retrieve Meta App ID from access token.');
  }

  // 2. Prepare sample buffer & mime type
  let buffer: Buffer;
  let mimeType: string;

  if (customBuffer && customBuffer.length > 0) {
    buffer = customBuffer;
    mimeType = customMimeType || (
      mediaType === 'DOCUMENT' ? 'application/pdf' :
      mediaType === 'IMAGE' ? 'image/jpeg' : 'video/mp4'
    );
  } else if (mediaType === 'DOCUMENT') {
    mimeType = 'application/pdf';
    // Minimal valid 1-page PDF
    buffer = Buffer.from(
      '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/MediaBox[0 0 612 792]/Parent 2 0 R>>endobj\nxref\n0 4\n0000000000 65535 f\n0000000010 00000 n\n0000000060 00000 n\n0000000117 00000 n\ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n190\n%%EOF'
    );
  } else if (mediaType === 'IMAGE') {
    mimeType = 'image/jpeg';
    // Minimal valid 1x1 JPEG
    buffer = Buffer.from(
      '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
      'base64'
    );
  } else {
    mimeType = 'video/mp4';
    // Minimal MP4 ftyp box
    buffer = Buffer.from('000000186674797069736f6d0000020069736f6d69736f326d703431', 'hex');
  }

  // 3. Initiate Upload Session on Meta Graph API
  const sessionUrl = `${getGraphUrl()}/${appId}/uploads?file_length=${buffer.length}&file_type=${encodeURIComponent(mimeType)}&access_token=${accessToken}`;
  const sessionRes = await axios.post(sessionUrl, null, { timeout: 15000 });
  const sessionId = sessionRes.data?.id;

  if (!sessionId) {
    throw new Error('Meta did not return an upload session ID.');
  }

  // 4. Upload File Buffer to Session
  const uploadRes = await axios.post(`${getGraphUrl()}/${sessionId}`, buffer, {
    headers: {
      Authorization: `OAuth ${accessToken}`,
      file_offset: 0,
      'Content-Type': mimeType
    },
    timeout: 25000
  });

  const headerHandle = uploadRes.data?.h;
  if (!headerHandle) {
    throw new Error('Meta upload completed but no header_handle was returned.');
  }

  return headerHandle;
}

/**
 * Submit New Template to Meta for Instant/Standard Review & Approval
 */
export async function createMetaTemplate(
  wabaId: string,
  accessToken: string,
  templateData: {
    name: string;
    category: 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';
    language: string;
    components: any[];
  }
): Promise<{ success: boolean; id?: string; status?: string; error?: string }> {
  try {
    const url = `${getGraphUrl()}/${wabaId}/message_templates`;
    const res = await axios.post(url, templateData, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      timeout: 25000
    });

    return {
      success: true,
      id: res.data?.id,
      status: res.data?.status || 'PENDING'
    };
  } catch (error: any) {
    const errorDetails = error.response?.data?.error;
    const msg = errorDetails?.error_user_msg || errorDetails?.message || error.message;
    return { success: false, error: msg };
  }
}

/**
 * Delete a Template from Meta WhatsApp Business Account
 */
export async function deleteMetaTemplate(
  wabaId: string,
  accessToken: string,
  templateName: string,
  templateId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    let url = `${getGraphUrl()}/${wabaId}/message_templates?name=${encodeURIComponent(templateName)}`;
    if (templateId) {
      url += `&hsm_id=${encodeURIComponent(templateId)}`;
    }

    const res = await axios.delete(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 15000
    });

    if (res.data?.success) {
      return { success: true };
    }
    return { success: true };
  } catch (error: any) {
    const errorData = error.response?.data?.error;
    // Auto self-healing if Meta reports missing asset ownership
    if (errorData?.code === 100 && (errorData?.message?.includes('Need permission') || errorData?.message?.includes('WhatsApp Business Account'))) {
      try {
        console.log('[MetaCloudApi] Auto-assigning WABA MANAGE permission to System User...');
        const [debugRes, wabaRes] = await Promise.all([
          axios.get(`${getGraphUrl()}/debug_token?input_token=${accessToken}&access_token=${accessToken}`),
          axios.get(`${getGraphUrl()}/${wabaId}?fields=owner_business_info`, {
            headers: { Authorization: `Bearer ${accessToken}` }
          })
        ]);
        const systemUserId = debugRes.data?.data?.user_id;
        const businessId = wabaRes.data?.owner_business_info?.id;

        if (systemUserId && businessId) {
          await axios.post(
            `${getGraphUrl()}/${wabaId}/assigned_users?business=${businessId}`,
            { user: systemUserId, tasks: ['MANAGE'] },
            { headers: { Authorization: `Bearer ${accessToken}` } }
          );

          // Retry deletion
          let retryUrl = `${getGraphUrl()}/${wabaId}/message_templates?name=${encodeURIComponent(templateName)}`;
          if (templateId) retryUrl += `&hsm_id=${encodeURIComponent(templateId)}`;
          const retryRes = await axios.delete(retryUrl, {
            headers: { Authorization: `Bearer ${accessToken}` },
            timeout: 15000
          });
          if (retryRes.data?.success) {
            return { success: true };
          }
        }
      } catch (selfHealErr: any) {
        console.warn('[MetaCloudApi] Self-heal attempt failed:', selfHealErr.message);
      }
    }

    const msg = error.response?.data?.error?.error_user_msg || error.response?.data?.error?.message || error.message;
    return { success: false, error: msg };
  }
}

/**
 * Check Marketing Messages API (MM API) Eligibility
 */
export async function checkMarketingMessagesEligibility(
  wabaId: string,
  accessToken: string
): Promise<{
  is_eligible: boolean;
  is_onboarded: boolean;
  reason?: string;
}> {
  try {
    const url = `${getGraphUrl()}/${wabaId}?fields=marketing_messages_onboarding_status,eligible_for_marketing_messages`;
    const res = await axios.get(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 10000
    });

    const isEligible = Boolean(res.data?.eligible_for_marketing_messages);
    const isOnboarded = res.data?.marketing_messages_onboarding_status === 'ONBOARDED';

    return { is_eligible: isEligible, is_onboarded: isOnboarded };
  } catch (e: any) {
    return { is_eligible: false, is_onboarded: false, reason: e.message };
  }
}

/**
 * Retrieve live Meta Account Health, Quality Rating, and Direct Action Links
 */
export async function getAccountHealth(userId: number): Promise<{
  connected: boolean;
  phone?: {
    id: string;
    verified_name?: string;
    display_phone_number?: string;
    quality_rating?: string;
    status?: string;
    code_verification_status?: string;
    throughput_level?: string;
  };
  waba_id?: string;
  currency?: string;
  business_verification_status?: string;
  account_review_status?: string;
  messaging_tier?: string;
  tier_limit_label?: string;
  direct_links?: {
    billing: string;
    verification: string;
    whatsapp_manager: string;
  };
  error?: string;
}> {
  const cfg = await getMetaConfig(userId);
  if (!cfg || !cfg.phone_number_id || !cfg.access_token) {
    return { connected: false };
  }

  try {
    const url = `${getGraphUrl()}/${cfg.phone_number_id}?fields=id,verified_name,display_phone_number,quality_rating,code_verification_status,status,throughput,messaging_limit_tier`;
    const res = await axios.get(url, {
      headers: { Authorization: `Bearer ${cfg.access_token}` },
      timeout: 10000
    });

    const phoneData = res.data || {};
    const wabaId = cfg.waba_id || '';

    let businessVerificationStatus = 'not_verified';
    let accountReviewStatus = 'UNKNOWN';
    let currency = 'INR';
    if (wabaId) {
      try {
        const wabaRes = await axios.get(
          `${getGraphUrl()}/${wabaId}?fields=business_verification_status,account_review_status,currency`,
          { headers: { Authorization: `Bearer ${cfg.access_token}` }, timeout: 8000 }
        );
        businessVerificationStatus = wabaRes.data?.business_verification_status || 'not_verified';
        accountReviewStatus = wabaRes.data?.account_review_status || 'UNKNOWN';
        currency = wabaRes.data?.currency || 'INR';
      } catch {}
    }

    const tier = phoneData.messaging_limit_tier || 'TIER_250';
    const tierLabels: Record<string, string> = {
      TIER_250: '250 Unique Contacts / 24 Hours',
      TIER_1K: '1,000 Unique Contacts / 24 Hours',
      TIER_10K: '10,000 Unique Contacts / 24 Hours',
      TIER_100K: '100,000 Unique Contacts / 24 Hours',
      TIER_UNLIMITED: 'Unlimited Contacts / 24 Hours'
    };

    return {
      connected: true,
      phone: {
        id: phoneData.id || cfg.phone_number_id,
        verified_name: phoneData.verified_name || cfg.verified_name || 'Official WhatsApp Business',
        display_phone_number: phoneData.display_phone_number || cfg.sender_number || '',
        quality_rating: phoneData.quality_rating || 'GREEN',
        status: phoneData.status || 'CONNECTED',
        code_verification_status: phoneData.code_verification_status || 'VERIFIED',
        throughput_level: phoneData.throughput?.level || 'STANDARD'
      },
      waba_id: wabaId,
      currency,
      business_verification_status: businessVerificationStatus,
      account_review_status: accountReviewStatus,
      messaging_tier: tier,
      tier_limit_label: tierLabels[tier] || '250 Unique Contacts / 24 Hours',
      direct_links: {
        billing: wabaId
          ? `https://business.facebook.com/billing_hub/payment_methods?asset_id=${wabaId}`
          : 'https://business.facebook.com/billing_hub/payment_methods',
        verification: 'https://business.facebook.com/settings/security',
        whatsapp_manager: wabaId
          ? `https://business.facebook.com/wa/manage/phone-numbers/?waba_id=${wabaId}`
          : 'https://business.facebook.com/wa/manage/home/'
      }
    };
  } catch (err: any) {
    console.warn('[MetaAPI] Failed to fetch account health from Meta:', err.response?.data || err.message);
    return {
      connected: true,
      phone: {
        id: cfg.phone_number_id,
        verified_name: cfg.verified_name || 'Official WhatsApp Business',
        display_phone_number: cfg.sender_number || '',
        quality_rating: 'GREEN',
        status: 'CONNECTED',
        code_verification_status: 'VERIFIED',
        throughput_level: 'STANDARD'
      },
      waba_id: cfg.waba_id,
      messaging_tier: 'TIER_250',
      tier_limit_label: '250 Unique Contacts / 24 Hours',
      direct_links: {
        billing: 'https://business.facebook.com/billing_hub/payment_methods',
        verification: 'https://business.facebook.com/settings/security',
        whatsapp_manager: 'https://business.facebook.com/wa/manage/home/'
      }
    };
  }
}

