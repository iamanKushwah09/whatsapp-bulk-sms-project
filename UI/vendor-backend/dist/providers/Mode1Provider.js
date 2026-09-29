"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.Mode1Provider = void 0;
const axios_1 = __importDefault(require("axios"));
const WPPCONNECT_URL = process.env.WPPCONNECT_URL || 'http://localhost:21465';
class Mode1Provider {
    async startSession(sessionId) {
        const targetSession = sessionId || 'default';
        try {
            // 1. Quick check if already connected
            try {
                const stRes = await axios_1.default.get(`${WPPCONNECT_URL}/api/status`, {
                    params: { session: targetSession },
                    timeout: 3000
                });
                if (stRes.data?.connected) {
                    return { qrCode: '' };
                }
            }
            catch (e) { }
            // 2. Poll for QR (max 2 quick attempts, 4500ms timeout) so UI never hangs
            const maxRetries = 2;
            for (let attempt = 0; attempt < maxRetries; attempt++) {
                try {
                    const response = await axios_1.default.get(`${WPPCONNECT_URL}/api/qr`, {
                        params: { session: targetSession },
                        responseType: 'arraybuffer',
                        headers: { Accept: '*/*' },
                        timeout: 4500
                    });
                    const contentType = String(response.headers['content-type'] || '');
                    // If it returned a PNG image
                    if (contentType.includes('image/')) {
                        const base64 = Buffer.from(response.data).toString('base64');
                        return { qrCode: `data:${contentType};base64,${base64}` };
                    }
                    if (contentType.includes('application/json')) {
                        const jsonStr = Buffer.from(response.data).toString('utf8');
                        const json = JSON.parse(jsonStr);
                        if (json.connected) {
                            return { qrCode: '' };
                        }
                        if (json.qrcode) {
                            return { qrCode: json.qrcode.startsWith('data:') ? json.qrcode : `data:image/png;base64,${json.qrcode}` };
                        }
                        if (json.urlcode) {
                            return { qrCode: json.urlcode };
                        }
                    }
                }
                catch (e) { }
                if (attempt < maxRetries - 1) {
                    await new Promise(r => setTimeout(r, 800));
                }
            }
            return { qrCode: '' };
        }
        catch (error) {
            console.error(`[Mode1Provider] Failed to start session:`, error.message);
            return { qrCode: '' };
        }
    }
    async getStatus(sessionId) {
        const targetSession = sessionId || 'default';
        try {
            const response = await axios_1.default.get(`${WPPCONNECT_URL}/api/status`, {
                params: { session: targetSession },
                timeout: 3500
            });
            const data = response.data;
            if (data.connected) {
                return 'connected';
            }
            if (data.status === 'CLOSED' || data.status === 'DISCONNECTED') {
                return 'disconnected';
            }
            return 'qr_pending';
        }
        catch (error) {
            return 'disconnected';
        }
    }
    formatPhoneNumber(to) {
        let clean = to.replace(/[^0-9]/g, '');
        if (clean.length === 10 && /^[6-9]/.test(clean)) {
            clean = '91' + clean;
        }
        return clean;
    }
    async sendMessage(sessionId, to, message) {
        try {
            const response = await axios_1.default.post(`${WPPCONNECT_URL}/api/send-message`, {
                session: sessionId || 'default',
                number: this.formatPhoneNumber(to),
                message
            }, { timeout: 15000 });
            return { success: response.data.success || response.data.status === 'SENT' };
        }
        catch (error) {
            const errorObj = error.response?.data?.error;
            const errorMsg = typeof errorObj === 'object'
                ? (errorObj?.message || JSON.stringify(errorObj))
                : (errorObj || error.response?.data?.message || error.message);
            return { success: false, error: String(errorMsg) };
        }
    }
    async sendBulk(sessionId, list) {
        try {
            const response = await axios_1.default.post(`${WPPCONNECT_URL}/api/send-bulk`, {
                session: sessionId || 'default',
                messages: list.map(item => ({ phone: this.formatPhoneNumber(item.to), message: item.message })),
                delayMs: 2000
            }, { timeout: 60000 });
            const results = response.data.results || [];
            return list.map(item => {
                const clean = this.formatPhoneNumber(item.to);
                const found = results.find((r) => r.phone === clean || r.number === clean || r.phone === item.to || r.number === item.to);
                return {
                    to: item.to,
                    success: found ? found.status === 'SENT' : false
                };
            });
        }
        catch (error) {
            console.error(`[Mode1Provider] Bulk sending failed:`, error.message);
            return list.map(item => ({ to: item.to, success: false }));
        }
    }
    async sendPhoto(sessionId, to, base64OrUrl, caption) {
        try {
            const response = await axios_1.default.post(`${WPPCONNECT_URL}/api/send-photo`, {
                session: sessionId || 'default',
                number: this.formatPhoneNumber(to),
                path: base64OrUrl,
                caption
            }, { timeout: 30000 });
            return { success: response.data.success || response.data.status === 'SENT' };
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
            const response = await axios_1.default.post(`${WPPCONNECT_URL}/api/send-video`, {
                session: sessionId || 'default',
                number: this.formatPhoneNumber(to),
                path: base64OrUrl,
                caption
            }, { timeout: 45000 });
            return { success: response.data.success || response.data.status === 'SENT' };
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
            const response = await axios_1.default.post(`${WPPCONNECT_URL}/api/send-document`, {
                session: sessionId || 'default',
                number: this.formatPhoneNumber(to),
                path: base64OrUrl,
                filename: filename || 'document.pdf',
                caption
            }, { timeout: 30000 });
            return { success: response.data.success || response.data.status === 'SENT' };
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
            await axios_1.default.post(`${WPPCONNECT_URL}/api/logout`, { session: sessionId || 'default' }, { timeout: 5000 });
        }
        catch (error) {
            console.error(`[Mode1Provider] Logout failed:`, error.message);
        }
    }
}
exports.Mode1Provider = Mode1Provider;
