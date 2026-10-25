"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.Mode3Provider = void 0;
const axios_1 = __importDefault(require("axios"));
const connection_1 = require("../db/connection");
const EVOLUTION_API_URL = process.env.EVOLUTION_API_URL || 'http://localhost:8080';
const EVOLUTION_API_KEY = process.env.AUTHENTICATION_API_KEY || process.env.EVOLUTION_API_KEY || '';
const META_GRAPH_URL = process.env.WA_BUSINESS_URL || 'https://graph.facebook.com';
const META_GRAPH_VERSION = process.env.WA_BUSINESS_VERSION || 'v20.0';
class Mode3Provider {
    /**
     * Helper to retrieve Meta Business config for given sessionId or userId
     */
    async getCredentials(sessionId) {
        try {
            let targetUserId = null;
            // If sessionId is formatted like 'usr_1_mode3', extract userId
            if (typeof sessionId === 'string' && sessionId.startsWith('usr_')) {
                const parts = sessionId.split('_');
                if (parts.length >= 2)
                    targetUserId = Number(parts[1]);
            }
            else if (typeof sessionId === 'number') {
                targetUserId = sessionId;
            }
            else if (!isNaN(Number(sessionId))) {
                targetUserId = Number(sessionId);
            }
            if ((0, connection_1.isFallback)()) {
                if (targetUserId) {
                    const config = connection_1.fallbackDb.meta_business_configs.find(c => c.user_id === targetUserId && c.status === 'connected');
                    if (config)
                        return config;
                }
                return connection_1.fallbackDb.meta_business_configs[0] || null;
            }
            const pool = await (0, connection_1.getDbPool)();
            if (!pool)
                return null;
            if (targetUserId) {
                const [rows] = await pool.query('SELECT * FROM meta_business_configs WHERE user_id = ? AND status = ? ORDER BY id DESC LIMIT 1', [targetUserId, 'connected']);
                if (rows.length > 0)
                    return rows[0];
            }
            // Default to latest connected config if specific user not found
            const [allRows] = await pool.query('SELECT * FROM meta_business_configs WHERE status = ? ORDER BY id DESC LIMIT 1', ['connected']);
            return allRows.length > 0 ? allRows[0] : null;
        }
        catch (e) {
            console.error('[Mode3Provider] Failed to fetch credentials:', e.message);
            return null;
        }
    }
    /**
     * Initialize Session & Verify Official Meta WhatsApp Cloud API / Evolution Instance
     */
    async startSession(sessionId) {
        try {
            const config = await this.getCredentials(sessionId);
            if (!config || !config.phone_number_id || !config.access_token) {
                // Check if Evolution API instance is available
                try {
                    const instanceName = sessionId || 'default';
                    const evoRes = await axios_1.default.get(`${EVOLUTION_API_URL}/instance/connect/${instanceName}`, {
                        headers: EVOLUTION_API_KEY ? { apikey: EVOLUTION_API_KEY } : {},
                        timeout: 3000
                    });
                    if (evoRes.data?.base64 || evoRes.data?.code) {
                        return { qrCode: evoRes.data.base64 || evoRes.data.code };
                    }
                }
                catch (evoErr) { }
                return { qrCode: '' };
            }
            // Verify Meta Cloud API credentials directly
            const verifyRes = await axios_1.default.get(`${META_GRAPH_URL}/${META_GRAPH_VERSION}/${config.phone_number_id}`, {
                headers: { Authorization: `Bearer ${config.access_token}` },
                timeout: 8000
            });
            if (verifyRes.data && verifyRes.data.id) {
                console.log(`[Mode3Provider] Meta Cloud API verified for Phone Number ID: ${config.phone_number_id} (${verifyRes.data.verified_name || 'Verified'})`);
                return { qrCode: '' }; // Official API is direct bearer auth, no QR scanning needed
            }
            return { qrCode: '' };
        }
        catch (error) {
            console.error(`[Mode3Provider] startSession error:`, error.response?.data || error.message);
            return { qrCode: '' };
        }
    }
    /**
     * Get Live Connection Status
     */
    async getStatus(sessionId) {
        try {
            const config = await this.getCredentials(sessionId);
            if (config && config.phone_number_id && config.access_token) {
                try {
                    const res = await axios_1.default.get(`${META_GRAPH_URL}/${META_GRAPH_VERSION}/${config.phone_number_id}`, {
                        headers: { Authorization: `Bearer ${config.access_token}` },
                        timeout: 6000
                    });
                    if (res.data && res.data.id) {
                        return 'connected';
                    }
                }
                catch (metaErr) {
                    console.warn('[Mode3Provider] Meta API status check failed:', metaErr.response?.data?.error?.message || metaErr.message);
                    return 'disconnected';
                }
            }
            // Fallback: Check Evolution API server
            try {
                const instanceName = sessionId || 'default';
                const res = await axios_1.default.get(`${EVOLUTION_API_URL}/instance/connectionState/${instanceName}`, {
                    headers: EVOLUTION_API_KEY ? { apikey: EVOLUTION_API_KEY } : {},
                    timeout: 4000
                });
                const state = res.data?.instance?.state || res.data?.state;
                if (state === 'open' || state === 'connected')
                    return 'connected';
                if (state === 'connecting')
                    return 'qr_pending';
            }
            catch (evoErr) { }
            return 'disconnected';
        }
        catch (error) {
            console.error(`[Mode3Provider] getStatus error:`, error.message);
            return 'disconnected';
        }
    }
    /**
     * Format phone number to clean digits with country code
     */
    formatRecipient(to) {
        let clean = String(to || '').replace(/[^\d]/g, '');
        if (clean.length === 10 && !clean.startsWith('91')) {
            // Default to India country code if 10-digit number
            clean = '91' + clean;
        }
        return clean;
    }
    /**
     * Send Text Message via Official Meta Cloud API / Evolution API
     */
    async sendMessage(sessionId, to, message) {
        try {
            const cleanTo = this.formatRecipient(to);
            const config = await this.getCredentials(sessionId);
            if (config && config.phone_number_id && config.access_token) {
                const url = `${META_GRAPH_URL}/${META_GRAPH_VERSION}/${config.phone_number_id}/messages`;
                const payload = {
                    messaging_product: 'whatsapp',
                    recipient_type: 'individual',
                    to: cleanTo,
                    type: 'text',
                    text: {
                        preview_url: true,
                        body: message
                    }
                };
                const response = await axios_1.default.post(url, payload, {
                    headers: {
                        Authorization: `Bearer ${config.access_token}`,
                        'Content-Type': 'application/json'
                    },
                    timeout: 15000
                });
                if (response.data?.messages && response.data.messages.length > 0) {
                    return { success: true };
                }
            }
            // Try via Evolution API
            const instanceName = sessionId || 'default';
            const evoRes = await axios_1.default.post(`${EVOLUTION_API_URL}/message/sendText/${instanceName}`, {
                number: cleanTo,
                text: message
            }, {
                headers: EVOLUTION_API_KEY ? { apikey: EVOLUTION_API_KEY } : {},
                timeout: 15000
            });
            if (evoRes.data?.key || evoRes.data?.status === 'PENDING' || evoRes.data?.status === 'SERVER_ACK') {
                return { success: true };
            }
            return { success: true };
        }
        catch (error) {
            const errorMsg = error.response?.data?.error?.message || error.response?.data?.message || error.message;
            console.error(`[Mode3Provider] sendMessage failed to ${to}:`, errorMsg);
            return { success: false, error: errorMsg };
        }
    }
    /**
     * Bulk Text Dispatch
     */
    async sendBulk(sessionId, list) {
        const results = [];
        for (const item of list) {
            const res = await this.sendMessage(sessionId, item.to, item.message);
            results.push({ to: item.to, success: res.success });
            await new Promise(r => setTimeout(r, 200));
        }
        return results;
    }
    /**
     * Send Photo Message via Official Meta Cloud API / Evolution API
     */
    async sendPhoto(sessionId, to, base64OrUrl, caption) {
        try {
            const cleanTo = this.formatRecipient(to);
            const config = await this.getCredentials(sessionId);
            if (config && config.phone_number_id && config.access_token) {
                const url = `${META_GRAPH_URL}/${META_GRAPH_VERSION}/${config.phone_number_id}/messages`;
                const payload = {
                    messaging_product: 'whatsapp',
                    recipient_type: 'individual',
                    to: cleanTo,
                    type: 'image',
                    image: {}
                };
                if (base64OrUrl.startsWith('http://') || base64OrUrl.startsWith('https://')) {
                    payload.image.link = base64OrUrl;
                    if (caption)
                        payload.image.caption = caption;
                }
                else {
                    payload.image.link = base64OrUrl;
                    if (caption)
                        payload.image.caption = caption;
                }
                const response = await axios_1.default.post(url, payload, {
                    headers: {
                        Authorization: `Bearer ${config.access_token}`,
                        'Content-Type': 'application/json'
                    },
                    timeout: 20000
                });
                if (response.data?.messages)
                    return { success: true };
            }
            // Try Evolution API
            const instanceName = sessionId || 'default';
            await axios_1.default.post(`${EVOLUTION_API_URL}/message/sendMedia/${instanceName}`, {
                number: cleanTo,
                mediaMessage: {
                    mediatype: 'image',
                    caption: caption || '',
                    media: base64OrUrl
                }
            }, {
                headers: EVOLUTION_API_KEY ? { apikey: EVOLUTION_API_KEY } : {},
                timeout: 20000
            });
            return { success: true };
        }
        catch (error) {
            const errorMsg = error.response?.data?.error?.message || error.response?.data?.message || error.message;
            return { success: false, error: errorMsg };
        }
    }
    /**
     * Send Video Message via Official Meta Cloud API / Evolution API
     */
    async sendVideo(sessionId, to, base64OrUrl, caption) {
        try {
            const cleanTo = this.formatRecipient(to);
            const config = await this.getCredentials(sessionId);
            if (config && config.phone_number_id && config.access_token) {
                const url = `${META_GRAPH_URL}/${META_GRAPH_VERSION}/${config.phone_number_id}/messages`;
                const payload = {
                    messaging_product: 'whatsapp',
                    recipient_type: 'individual',
                    to: cleanTo,
                    type: 'video',
                    video: {
                        link: base64OrUrl,
                        caption: caption || ''
                    }
                };
                const response = await axios_1.default.post(url, payload, {
                    headers: {
                        Authorization: `Bearer ${config.access_token}`,
                        'Content-Type': 'application/json'
                    },
                    timeout: 30000
                });
                if (response.data?.messages)
                    return { success: true };
            }
            // Try Evolution API
            const instanceName = sessionId || 'default';
            await axios_1.default.post(`${EVOLUTION_API_URL}/message/sendMedia/${instanceName}`, {
                number: cleanTo,
                mediaMessage: {
                    mediatype: 'video',
                    caption: caption || '',
                    media: base64OrUrl
                }
            }, {
                headers: EVOLUTION_API_KEY ? { apikey: EVOLUTION_API_KEY } : {},
                timeout: 30000
            });
            return { success: true };
        }
        catch (error) {
            const errorMsg = error.response?.data?.error?.message || error.response?.data?.message || error.message;
            return { success: false, error: errorMsg };
        }
    }
    /**
     * Send Document / PDF via Official Meta Cloud API / Evolution API
     */
    async sendDocument(sessionId, to, base64OrUrl, filename, caption) {
        try {
            const cleanTo = this.formatRecipient(to);
            const config = await this.getCredentials(sessionId);
            if (config && config.phone_number_id && config.access_token) {
                const url = `${META_GRAPH_URL}/${META_GRAPH_VERSION}/${config.phone_number_id}/messages`;
                const payload = {
                    messaging_product: 'whatsapp',
                    recipient_type: 'individual',
                    to: cleanTo,
                    type: 'document',
                    document: {
                        link: base64OrUrl,
                        filename: filename || 'document.pdf',
                        caption: caption || ''
                    }
                };
                const response = await axios_1.default.post(url, payload, {
                    headers: {
                        Authorization: `Bearer ${config.access_token}`,
                        'Content-Type': 'application/json'
                    },
                    timeout: 30000
                });
                if (response.data?.messages)
                    return { success: true };
            }
            // Try Evolution API
            const instanceName = sessionId || 'default';
            await axios_1.default.post(`${EVOLUTION_API_URL}/message/sendMedia/${instanceName}`, {
                number: cleanTo,
                mediaMessage: {
                    mediatype: 'document',
                    fileName: filename || 'document.pdf',
                    caption: caption || '',
                    media: base64OrUrl
                }
            }, {
                headers: EVOLUTION_API_KEY ? { apikey: EVOLUTION_API_KEY } : {},
                timeout: 30000
            });
            return { success: true };
        }
        catch (error) {
            const errorMsg = error.response?.data?.error?.message || error.response?.data?.message || error.message;
            return { success: false, error: errorMsg };
        }
    }
    /**
     * Disconnect / Logout
     */
    async logoutSession(sessionId) {
        try {
            let targetUserId = null;
            if (typeof sessionId === 'string' && sessionId.startsWith('usr_')) {
                const parts = sessionId.split('_');
                if (parts.length >= 2)
                    targetUserId = Number(parts[1]);
            }
            else if (!isNaN(Number(sessionId))) {
                targetUserId = Number(sessionId);
            }
            if ((0, connection_1.isFallback)()) {
                if (targetUserId) {
                    const config = connection_1.fallbackDb.meta_business_configs.find(c => c.user_id === targetUserId);
                    if (config)
                        config.status = 'disconnected';
                }
            }
            else {
                const pool = await (0, connection_1.getDbPool)();
                if (pool && targetUserId) {
                    await pool.query('UPDATE meta_business_configs SET status = ? WHERE user_id = ?', ['disconnected', targetUserId]);
                }
            }
        }
        catch (e) {
            console.error('[Mode3Provider] logoutSession error:', e.message);
        }
    }
    /**
     * Fetch Approved Message Templates from Meta Graph API using WABA ID
     */
    async getTemplates(sessionId) {
        try {
            const config = await this.getCredentials(sessionId);
            if (!config || !config.access_token || !config.waba_id) {
                return [];
            }
            const url = `${META_GRAPH_URL}/${META_GRAPH_VERSION}/${config.waba_id}/message_templates?fields=name,status,category,language,components&limit=100`;
            const response = await axios_1.default.get(url, {
                headers: { Authorization: `Bearer ${config.access_token}` },
                timeout: 15000
            });
            if (response.data && Array.isArray(response.data.data)) {
                return response.data.data;
            }
            return [];
        }
        catch (error) {
            console.error('[Mode3Provider] getTemplates error:', error.response?.data?.error?.message || error.message);
            return [];
        }
    }
    /**
     * Check MM API for WhatsApp Onboarding & Eligibility Status
     */
    async getOnboardingStatus(sessionId) {
        try {
            const config = await this.getCredentials(sessionId);
            if (!config || !config.access_token || !config.waba_id) {
                return { status: 'NOT_CONFIGURED', is_eligible: false, is_onboarded: false };
            }
            const url = `${META_GRAPH_URL}/${META_GRAPH_VERSION}/${config.waba_id}?fields=marketing_messages_onboarding_status,owner_business_info`;
            const response = await axios_1.default.get(url, {
                headers: { Authorization: `Bearer ${config.access_token}` },
                timeout: 10000
            });
            const raw = response.data || {};
            const status = raw.marketing_messages_onboarding_status || 'UNKNOWN';
            const is_onboarded = status === 'ONBOARDED';
            const is_eligible = status === 'ELIGIBLE' || is_onboarded;
            return {
                status,
                waba_id: config.waba_id,
                is_eligible,
                is_onboarded,
                raw
            };
        }
        catch (error) {
            console.error('[Mode3Provider] getOnboardingStatus error:', error.response?.data?.error?.message || error.message);
            return { status: 'ERROR', is_eligible: false, is_onboarded: false };
        }
    }
    /**
     * Send WhatsApp Template Message via Official Cloud API or Marketing Messages API (MM API)
     */
    async sendTemplate(sessionId, to, templateName, languageCode = 'en', components = [], options) {
        try {
            const cleanTo = this.formatRecipient(to);
            const config = await this.getCredentials(sessionId);
            if (!config || !config.phone_number_id || !config.access_token) {
                return { success: false, error: 'Official WhatsApp Business credentials not found or not connected' };
            }
            // Check whether to use Marketing Messages API endpoint or Standard Cloud API messages endpoint
            const isMarketing = options?.isMarketingMessagesApi === true;
            const endpoint = isMarketing ? 'marketing_messages' : 'messages';
            const url = `${META_GRAPH_URL}/${META_GRAPH_VERSION}/${config.phone_number_id}/${endpoint}`;
            const payload = {
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: cleanTo,
                type: 'template',
                template: {
                    name: templateName,
                    language: {
                        code: languageCode
                    },
                    components: components && components.length > 0 ? components : []
                }
            };
            // MM API data sharing parameter
            if (isMarketing && options?.messageActivitySharing !== undefined) {
                payload.message_activity_sharing = Boolean(options.messageActivitySharing);
            }
            let response;
            try {
                response = await axios_1.default.post(url, payload, {
                    headers: {
                        Authorization: `Bearer ${config.access_token}`,
                        'Content-Type': 'application/json'
                    },
                    timeout: 25000
                });
            }
            catch (err) {
                const errorData = err.response?.data?.error;
                // If MM API endpoint fails with 134100 (Only marketing messages supported because template is UTILITY),
                // seamlessly fallback to standard Meta Cloud API /messages endpoint which supports all template categories!
                if (isMarketing && (errorData?.code === 134100 || errorData?.message?.includes('marketing messages'))) {
                    const fallbackUrl = `${META_GRAPH_URL}/${META_GRAPH_VERSION}/${config.phone_number_id}/messages`;
                    const fallbackPayload = { ...payload };
                    delete fallbackPayload.message_activity_sharing;
                    response = await axios_1.default.post(fallbackUrl, fallbackPayload, {
                        headers: {
                            Authorization: `Bearer ${config.access_token}`,
                            'Content-Type': 'application/json'
                        },
                        timeout: 25000
                    });
                }
                else {
                    throw err;
                }
            }
            if (response.data?.messages && response.data.messages.length > 0) {
                return { success: true };
            }
            return { success: true };
        }
        catch (error) {
            const errorData = error.response?.data?.error;
            const errorMsg = errorData ? `${errorData.message} (${errorData.code || 'META_ERR'}${errorData.error_subcode ? ':' + errorData.error_subcode : ''})` : error.message;
            console.error(`[Mode3Provider] sendTemplate failed to ${to}:`, errorMsg);
            return { success: false, error: errorMsg };
        }
    }
    /**
     * Upload media file (PDF/Image/Video) to Meta Cloud API and return the media ID
     */
    async uploadMedia(sessionId, base64Data, filename = 'file.pdf', defaultMimeType = 'application/pdf') {
        try {
            const config = await this.getCredentials(sessionId);
            if (!config || !config.phone_number_id || !config.access_token) {
                return { error: 'Official WhatsApp Business credentials not found' };
            }
            // Extract raw base64 and mime type if data URI
            let mimeType = defaultMimeType;
            let cleanBase64 = base64Data;
            const dataUriMatch = base64Data.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
            if (dataUriMatch) {
                mimeType = dataUriMatch[1];
                cleanBase64 = dataUriMatch[2];
            }
            const fileBuffer = Buffer.from(cleanBase64, 'base64');
            const blob = new Blob([fileBuffer], { type: mimeType });
            const form = new FormData();
            form.append('file', blob, filename || 'Invoice.pdf');
            form.append('messaging_product', 'whatsapp');
            form.append('type', mimeType);
            const url = `${META_GRAPH_URL}/${META_GRAPH_VERSION}/${config.phone_number_id}/media`;
            const response = await axios_1.default.post(url, form, {
                headers: {
                    Authorization: `Bearer ${config.access_token}`
                },
                timeout: 30000
            });
            if (response.data && response.data.id) {
                return { id: response.data.id };
            }
            return { error: 'Meta media upload did not return a valid media ID' };
        }
        catch (error) {
            const errorData = error.response?.data?.error;
            const errorMsg = errorData ? `${errorData.message} (${errorData.code || 'META_UPLOAD_ERR'})` : error.message;
            console.error(`[Mode3Provider] uploadMedia failed:`, errorMsg);
            return { error: errorMsg };
        }
    }
}
exports.Mode3Provider = Mode3Provider;
