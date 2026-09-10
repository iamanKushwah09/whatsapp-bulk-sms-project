"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.Mode2Provider = void 0;
const axios_1 = __importDefault(require("axios"));
const BAILEYS_URL = process.env.BAILEYS_URL || 'http://localhost:3002';
class Mode2Provider {
    async startSession(sessionId) {
        try {
            // Map custom session requests to Baileys default session
            const response = await axios_1.default.get(`${BAILEYS_URL}/api/qr`, {
                params: { format: 'json', session: 'default' }
            });
            const data = response.data;
            if (data.connected && data.authenticated) {
                return { qrCode: '' };
            }
            return { qrCode: data.qr || '' };
        }
        catch (error) {
            console.error(`[Mode2Provider] Failed to get Baileys QR:`, error.message);
            throw new Error(`Failed to initialize session in Baileys: ${error.message}`);
        }
    }
    async getStatus(sessionId) {
        try {
            const response = await axios_1.default.get(`${BAILEYS_URL}/api/status`, {
                params: { session: 'default' }
            });
            const data = response.data;
            if (data.connected) {
                return 'connected';
            }
            if (data.status === 'QR_READY') {
                return 'qr_pending';
            }
            return 'disconnected';
        }
        catch (error) {
            console.error(`[Mode2Provider] Failed to get status:`, error.message);
            return 'disconnected';
        }
    }
    async sendMessage(sessionId, to, message) {
        try {
            const response = await axios_1.default.post(`${BAILEYS_URL}/api/send-message`, {
                session: 'default',
                number: to,
                message
            });
            return { success: response.data.success };
        }
        catch (error) {
            const errorMsg = error.response?.data?.error || error.message;
            return { success: false, error: errorMsg };
        }
    }
    async sendBulk(sessionId, list) {
        try {
            const response = await axios_1.default.post(`${BAILEYS_URL}/api/send-bulk`, {
                session: 'default',
                numbers: list.map(item => item.to),
                message: list[0]?.message || '',
                delayMs: 2000
            });
            const results = response.data.results || [];
            return list.map(item => {
                const found = results.find((r) => r.number === item.to);
                return {
                    to: item.to,
                    success: found ? found.status === 'sent' : false
                };
            });
        }
        catch (error) {
            console.error(`[Mode2Provider] Bulk sending failed:`, error.message);
            return list.map(item => ({ to: item.to, success: false }));
        }
    }
    getMediaPayload(to, base64OrUrl, caption) {
        const isBase64 = base64OrUrl.startsWith('data:') || (!base64OrUrl.startsWith('http') && base64OrUrl.length > 200);
        return {
            session: 'default',
            number: to,
            caption,
            ...(isBase64 ? { base64: base64OrUrl } : { path: base64OrUrl })
        };
    }
    async sendPhoto(sessionId, to, base64OrUrl, caption) {
        try {
            const response = await axios_1.default.post(`${BAILEYS_URL}/api/send-photo`, this.getMediaPayload(to, base64OrUrl, caption));
            return { success: response.data.success };
        }
        catch (error) {
            const errorObj = error.response?.data?.error;
            const errorMsg = typeof errorObj === 'object'
                ? (errorObj?.message || JSON.stringify(errorObj))
                : (errorObj || error.response?.data?.message || error.message);
            return { success: false, error: String(errorMsg) };
        }
    }
    async sendVideo(sessionId, to, base64OrUrl, caption) {
        try {
            const response = await axios_1.default.post(`${BAILEYS_URL}/api/send-video`, this.getMediaPayload(to, base64OrUrl, caption));
            return { success: response.data.success };
        }
        catch (error) {
            const errorObj = error.response?.data?.error;
            const errorMsg = typeof errorObj === 'object'
                ? (errorObj?.message || JSON.stringify(errorObj))
                : (errorObj || error.response?.data?.message || error.message);
            return { success: false, error: String(errorMsg) };
        }
    }
    async sendDocument(sessionId, to, base64OrUrl, filename, caption) {
        try {
            const payload = {
                ...this.getMediaPayload(to, base64OrUrl, caption),
                filename: filename || 'document.pdf'
            };
            const response = await axios_1.default.post(`${BAILEYS_URL}/api/send-document`, payload);
            return { success: response.data.success };
        }
        catch (error) {
            const errorObj = error.response?.data?.error;
            const errorMsg = typeof errorObj === 'object'
                ? (errorObj?.message || JSON.stringify(errorObj))
                : (errorObj || error.response?.data?.message || error.message);
            return { success: false, error: String(errorMsg) };
        }
    }
    async logoutSession(sessionId) {
        try {
            await axios_1.default.post(`${BAILEYS_URL}/api/logout`, {
                session: 'default'
            });
            console.log(`[Mode2Provider] Baileys session logged out.`);
        }
        catch (error) {
            console.error(`[Mode2Provider] Failed to logout Baileys session:`, error.message);
        }
    }
}
exports.Mode2Provider = Mode2Provider;
