import axios from 'axios';
import { IWhatsAppProvider } from './IWhatsAppProvider';

const WPPCONNECT_URL = process.env.WPPCONNECT_URL || 'http://localhost:21465';

export class Mode1Provider implements IWhatsAppProvider {
  async startSession(sessionId: string): Promise<{ qrCode: string }> {
    const targetSession = sessionId || 'default';
    try {
      // 1. Quick check if already connected
      try {
        const stRes = await axios.get(`${WPPCONNECT_URL}/api/status`, {
          params: { session: targetSession },
          timeout: 3000
        });
        if (stRes.data?.connected) {
          return { qrCode: '' };
        }
      } catch (e) {}

      // 2. Poll for QR (max 2 quick attempts, 4500ms timeout) so UI never hangs
      const maxRetries = 2;
      for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
          const response = await axios.get(`${WPPCONNECT_URL}/api/qr`, {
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
        } catch (e: any) {}

        if (attempt < maxRetries - 1) {
          await new Promise(r => setTimeout(r, 800));
        }
      }

      return { qrCode: '' };
    } catch (error: any) {
      console.error(`[Mode1Provider] Failed to start session:`, error.message);
      return { qrCode: '' };
    }
  }

  async getStatus(sessionId: string): Promise<'qr_pending' | 'connected' | 'disconnected' | 'failed'> {
    const targetSession = sessionId || 'default';
    try {
      const response = await axios.get(`${WPPCONNECT_URL}/api/status`, {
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
    } catch (error: any) {
      return 'disconnected';
    }
  }

  private formatPhoneNumber(to: string): string {
    let clean = to.replace(/[^0-9]/g, '');
    if (clean.length === 10 && /^[6-9]/.test(clean)) {
      clean = '91' + clean;
    }
    return clean;
  }

  async sendMessage(sessionId: string, to: string, message: string): Promise<{ success: boolean; error?: string }> {
    try {
      const response = await axios.post(`${WPPCONNECT_URL}/api/send-message`, {
        session: sessionId || 'default',
        number: this.formatPhoneNumber(to),
        message
      }, { timeout: 15000 });
      return { success: response.data.success || response.data.status === 'SENT' };
    } catch (error: any) {
      const errorObj = error.response?.data?.error;
      const errorMsg = typeof errorObj === 'object'
        ? (errorObj?.message || JSON.stringify(errorObj))
        : (errorObj || error.response?.data?.message || error.message);
      return { success: false, error: String(errorMsg) };
    }
  }

  async sendBulk(sessionId: string, list: { to: string; message: string }[]): Promise<Array<{ to: string; success: boolean }>> {
    try {
      const response = await axios.post(`${WPPCONNECT_URL}/api/send-bulk`, {
        session: sessionId || 'default',
        messages: list.map(item => ({ phone: this.formatPhoneNumber(item.to), message: item.message })),
        delayMs: 2000
      }, { timeout: 60000 });
      
      const results = response.data.results || [];
      return list.map(item => {
        const clean = this.formatPhoneNumber(item.to);
        const found = results.find((r: any) => r.phone === clean || r.number === clean || r.phone === item.to || r.number === item.to);
        return {
          to: item.to,
          success: found ? found.status === 'SENT' : false
        };
      });
    } catch (error: any) {
      console.error(`[Mode1Provider] Bulk sending failed:`, error.message);
      return list.map(item => ({ to: item.to, success: false }));
    }
  }

  async sendPhoto(sessionId: string, to: string, base64OrUrl: string, caption?: string): Promise<{ success: boolean; error?: string }> {
    try {
      const response = await axios.post(`${WPPCONNECT_URL}/api/send-photo`, {
        session: sessionId || 'default',
        number: this.formatPhoneNumber(to),
        path: base64OrUrl,
        caption
      }, { timeout: 30000 });
      return { success: response.data.success || response.data.status === 'SENT' };
    } catch (error: any) {
      const errorObj = error.response?.data?.error;
      const errorMsg = typeof errorObj === 'object'
        ? (errorObj?.message || JSON.stringify(errorObj))
        : (errorObj || error.response?.data?.message || error.message);
      return { success: false, error: String(errorMsg) };
    }
  }

  async sendVideo(sessionId: string, to: string, base64OrUrl: string, caption?: string): Promise<{ success: boolean; error?: string }> {
    try {
      const response = await axios.post(`${WPPCONNECT_URL}/api/send-video`, {
        session: sessionId || 'default',
        number: this.formatPhoneNumber(to),
        path: base64OrUrl,
        caption
      }, { timeout: 45000 });
      return { success: response.data.success || response.data.status === 'SENT' };
    } catch (error: any) {
      const errorObj = error.response?.data?.error;
      const errorMsg = typeof errorObj === 'object'
        ? (errorObj?.message || JSON.stringify(errorObj))
        : (errorObj || error.response?.data?.message || error.message);
      return { success: false, error: String(errorMsg) };
    }
  }

  async sendDocument(sessionId: string, to: string, base64OrUrl: string, filename?: string, caption?: string): Promise<{ success: boolean; error?: string }> {
    try {
      const response = await axios.post(`${WPPCONNECT_URL}/api/send-document`, {
        session: sessionId || 'default',
        number: this.formatPhoneNumber(to),
        path: base64OrUrl,
        filename: filename || 'document.pdf',
        caption
      }, { timeout: 30000 });
      return { success: response.data.success || response.data.status === 'SENT' };
    } catch (error: any) {
      const errorObj = error.response?.data?.error;
      const errorMsg = typeof errorObj === 'object'
        ? (errorObj?.message || JSON.stringify(errorObj))
        : (errorObj || error.response?.data?.message || error.message);
      return { success: false, error: String(errorMsg) };
    }
  }

  async logoutSession(sessionId: string): Promise<void> {
    try {
      await axios.post(`${WPPCONNECT_URL}/api/logout`, { session: sessionId || 'default' }, { timeout: 5000 });
    } catch (error: any) {
      console.error(`[Mode1Provider] Logout failed:`, error.message);
    }
  }
}
