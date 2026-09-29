import axios from 'axios';
import { IWhatsAppProvider } from './IWhatsAppProvider';

const getWppConnectUrl = () => (process.env.WPPCONNECT_URL || 'http://localhost:21465').replace(/\/+$/, '');

export class Mode1Provider implements IWhatsAppProvider {
  async startSession(sessionId: string): Promise<{ qrCode: string }> {
    const baseUrl = getWppConnectUrl();
    const targetSession = 'default';
    try {
      // 1. Quick check if already connected
      try {
        const stRes = await axios.get(`${baseUrl}/api/status`, {
          params: { session: targetSession },
          timeout: 6000
        });
        if (stRes.data?.connected) {
          return { qrCode: '' };
        }
      } catch (e) {}

      // 2. Poll for QR (up to 8 attempts, giving Chromium up to 25+ seconds to spin up)
      const maxRetries = 8;
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
          console.log(`[Mode1Provider] Polling WPPConnect QR for session '${targetSession}' from ${baseUrl}/api/qr (Attempt ${attempt}/${maxRetries})`);
          const response = await axios.get(`${baseUrl}/api/qr`, {
            params: { session: targetSession },
            responseType: 'arraybuffer',
            headers: { Accept: '*/*' },
            timeout: 12000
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
            if (json.status === 'INITIALIZING') {
              console.log(`[Mode1Provider] WPPConnect browser is initializing... Waiting before next poll.`);
            }
          }
        } catch (e: any) {
          console.warn(`[Mode1Provider] Attempt ${attempt} failed:`, e.message);
        }

        if (attempt < maxRetries) {
          await new Promise(r => setTimeout(r, 2000));
        }
      }

      return { qrCode: '' };
    } catch (error: any) {
      console.error(`[Mode1Provider] Failed to start session on ${baseUrl}:`, error.message);
      return { qrCode: '' };
    }
  }

  async getStatus(sessionId: string): Promise<'qr_pending' | 'connected' | 'disconnected' | 'failed'> {
    const baseUrl = getWppConnectUrl();
    const targetSession = 'default';
    try {
      const response = await axios.get(`${baseUrl}/api/status`, {
        params: { session: targetSession },
        timeout: 8000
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
    const baseUrl = getWppConnectUrl();
    try {
      const response = await axios.post(`${baseUrl}/api/send-message`, {
        session: 'default',
        number: this.formatPhoneNumber(to),
        message
      }, { timeout: 25000 });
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
    const baseUrl = getWppConnectUrl();
    try {
      const response = await axios.post(`${baseUrl}/api/send-bulk`, {
        session: 'default',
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
      console.error(`[Mode1Provider] Bulk sending failed on ${baseUrl}:`, error.message);
      return list.map(item => ({ to: item.to, success: false }));
    }
  }

  async sendPhoto(sessionId: string, to: string, base64OrUrl: string, caption?: string): Promise<{ success: boolean; error?: string }> {
    const baseUrl = getWppConnectUrl();
    try {
      const response = await axios.post(`${baseUrl}/api/send-photo`, {
        session: 'default',
        number: this.formatPhoneNumber(to),
        path: base64OrUrl,
        caption
      }, { timeout: 35000 });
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
    const baseUrl = getWppConnectUrl();
    try {
      const response = await axios.post(`${baseUrl}/api/send-video`, {
        session: 'default',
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
    const baseUrl = getWppConnectUrl();
    try {
      const response = await axios.post(`${baseUrl}/api/send-document`, {
        session: 'default',
        number: this.formatPhoneNumber(to),
        path: base64OrUrl,
        filename: filename || 'document.pdf',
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

  async logoutSession(sessionId: string): Promise<void> {
    const baseUrl = getWppConnectUrl();
    try {
      await axios.post(`${baseUrl}/api/logout`, { session: 'default' }, { timeout: 8000 });
    } catch (error: any) {
      console.error(`[Mode1Provider] Logout failed on ${baseUrl}:`, error.message);
    }
  }
}
