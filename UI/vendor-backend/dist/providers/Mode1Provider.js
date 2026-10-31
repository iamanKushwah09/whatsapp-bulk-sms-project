"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.Mode1Provider = void 0;
const axios_1 = __importDefault(require("axios"));
const getWppConnectUrl = () => (process.env.WPPCONNECT_URL ||
    process.env.MODE1_WPPCONNECT_URL ||
    process.env.WPP_CONNECT_URL ||
    'http://localhost:21465').trim().replace(/\/+$/, '');
class Mode1Provider {
    /**
     * Non-blocking session initializer:
     * Quickly triggers browser startup on WPPConnect and returns within 3-5 seconds.
     */
    async startSession(sessionId) {
        const baseUrl = getWppConnectUrl();
        const targetSession = sessionId || 'default';
        try {
            // 1. Quick check if already connected
            try {
                const stRes = await axios_1.default.get(`${baseUrl}/api/status`, {
                    params: { session: targetSession },
                    timeout: 4000
                });
                if (stRes.data?.connected) {
                    return { qrCode: '' };
                }
            }
            catch (e) { }
            // 2. Trigger session start on WPPConnect (/api/qr triggers opendata in wppconnect)
            for (let attempt = 1; attempt <= 2; attempt++) {
                try {
                    console.log(`[Mode1Provider] Initializing WPPConnect QR trigger (${baseUrl}/api/qr) Attempt ${attempt}/2`);
                    const response = await axios_1.default.get(`${baseUrl}/api/qr`, {
                        params: { session: targetSession, format: 'json' },
                        responseType: 'arraybuffer',
                        headers: { Accept: '*/*' },
                        timeout: 12000
                    });
                    const contentType = String(response.headers['content-type'] || '').toLowerCase();
                    const buffer = Buffer.from(response.data);
                    const isPng = buffer.length > 4 && buffer.slice(0, 4).toString('hex') === '89504e47';
                    if (contentType.includes('image/') || isPng) {
                        const base64 = buffer.toString('base64');
                        const mime = contentType.includes('image/') ? contentType : 'image/png';
                        return { qrCode: `data:${mime};base64,${base64}` };
                    }
                    if (contentType.includes('application/json') || buffer.toString('utf8').trim().startsWith('{')) {
                        const json = JSON.parse(buffer.toString('utf8'));
                        if (json.connected)
                            return { qrCode: '' };
                        if (json.qrcode && typeof json.qrcode === 'string' && json.qrcode.length > 50) {
                            return { qrCode: json.qrcode.startsWith('data:') ? json.qrcode : `data:image/png;base64,${json.qrcode}` };
                        }
                        if (json.status === 'INITIALIZING' || json.status === 'QRCODE' || json.status === 'QR_PENDING' || (json.message && json.message.includes('Chromium'))) {
                            return { qrCode: '' };
                        }
                    }
                }
                catch (e) {
                    console.warn(`[Mode1Provider] Attempt ${attempt} notice:`, e.message);
                }
                if (attempt < 2) {
                    await new Promise(r => setTimeout(r, 1200));
                }
            }
            // Browser launch is now triggered in background; return so frontend can start fast-polling
            return { qrCode: '' };
        }
        catch (error) {
            console.error(`[Mode1Provider] Failed to trigger session on ${baseUrl}:`, error.message);
            return { qrCode: '' };
        }
    }
    /**
     * Lightweight single-call QR fetcher for live polling
     */
    async fetchQr(sessionId) {
        const baseUrl = getWppConnectUrl();
        const targetSession = sessionId || 'default';
        try {
            const response = await axios_1.default.get(`${baseUrl}/api/qr`, {
                params: { session: targetSession, format: 'json' },
                responseType: 'arraybuffer',
                headers: { Accept: '*/*' },
                timeout: 12000
            });
            const contentType = String(response.headers['content-type'] || '').toLowerCase();
            const buffer = Buffer.from(response.data);
            const isPng = buffer.length > 4 && buffer.slice(0, 4).toString('hex') === '89504e47';
            if (contentType.includes('image/') || isPng) {
                const base64 = buffer.toString('base64');
                const mime = contentType.includes('image/') ? contentType : 'image/png';
                return { qrCode: `data:${mime};base64,${base64}`, status: 'qr_pending' };
            }
            if (contentType.includes('application/json') || buffer.toString('utf8').trim().startsWith('{')) {
                const json = JSON.parse(buffer.toString('utf8'));
                if (json.connected) {
                    return { qrCode: '', status: 'connected' };
                }
                if (json.qrcode && typeof json.qrcode === 'string' && json.qrcode.length > 50) {
                    const qr = json.qrcode.startsWith('data:') ? json.qrcode : `data:image/png;base64,${json.qrcode}`;
                    return { qrCode: qr, status: 'qr_pending' };
                }
                if (json.status === 'INITIALIZING' || json.status === 'QRCODE' || json.status === 'QR_PENDING' || (json.message && json.message.includes('Chromium'))) {
                    return { qrCode: '', status: 'qr_pending' };
                }
            }
            return { qrCode: '', status: 'qr_pending' };
        }
        catch (e) {
            return { qrCode: '', status: 'qr_pending' };
        }
    }
    async getStatus(sessionId) {
        const baseUrl = getWppConnectUrl();
        const targetSession = sessionId || 'default';
        try {
            const response = await axios_1.default.get(`${baseUrl}/api/status`, {
                params: { session: targetSession },
                timeout: 5000
            });
            const data = response.data;
            if (data && data.connected) {
                return 'connected';
            }
            if (data && (data.status === 'QRCODE' || data.status === 'QR_PENDING' || data.status === 'INITIALIZING')) {
                return 'qr_pending';
            }
            if (data && (data.status === 'CLOSED' || data.status === 'DISCONNECTED')) {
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
        const baseUrl = getWppConnectUrl();
        try {
            const response = await axios_1.default.post(`${baseUrl}/api/send-message`, {
                session: sessionId || 'default',
                number: this.formatPhoneNumber(to),
                message
            }, { timeout: 25000 });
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
        const baseUrl = getWppConnectUrl();
        try {
            const response = await axios_1.default.post(`${baseUrl}/api/send-bulk`, {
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
            console.error(`[Mode1Provider] Bulk sending failed on ${baseUrl}:`, error.message);
            return list.map(item => ({ to: item.to, success: false }));
        }
    }
    async sendPhoto(sessionId, to, base64OrUrl, caption) {
        const baseUrl = getWppConnectUrl();
        try {
            const response = await axios_1.default.post(`${baseUrl}/api/send-photo`, {
                session: sessionId || 'default',
                number: this.formatPhoneNumber(to),
                path: base64OrUrl,
                caption
            }, { timeout: 35000 });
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
        const baseUrl = getWppConnectUrl();
        try {
            const response = await axios_1.default.post(`${baseUrl}/api/send-video`, {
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
        const baseUrl = getWppConnectUrl();
        try {
            const response = await axios_1.default.post(`${baseUrl}/api/send-document`, {
                session: sessionId || 'default',
                number: this.formatPhoneNumber(to),
                path: base64OrUrl,
                filename: filename || 'document.pdf',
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
    async logoutSession(sessionId) {
        const baseUrl = getWppConnectUrl();
        try {
            await axios_1.default.post(`${baseUrl}/api/logout`, { session: sessionId || 'default' }, { timeout: 8000 });
        }
        catch (error) {
            console.error(`[Mode1Provider] Logout failed on ${baseUrl}:`, error.message);
        }
    }
}
exports.Mode1Provider = Mode1Provider;
