import axios from 'axios';
import { IWhatsAppProvider } from './IWhatsAppProvider';

const getBaileysUrl = () => (
  process.env.BAILEYS_URL ||
  process.env.MODE2_BAILEYS_URL ||
  'http://localhost:3002'
).trim().replace(/\/+$/, '');

export class Mode2Provider implements IWhatsAppProvider {
  async startSession(sessionId: string): Promise<{ qrCode: string }> {
    const baseUrl = getBaileysUrl();
    const maxAttempts = 3;
    let lastError: any = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        console.log(`[Mode2Provider] Fetching Baileys QR for session '${sessionId}' from: ${baseUrl}/api/qr (Attempt ${attempt}/${maxAttempts})`);
        const response = await axios.get(`${baseUrl}/api/qr`, {
          params: { format: 'json', session: sessionId || 'default' },
          timeout: 10000,
          headers: { Accept: 'application/json' }
        });

        const data = response.data;
        if (data && data.connected && data.authenticated) {
          return { qrCode: '' };
        }
        if (data && data.qr) {
          return { qrCode: data.qr };
        }
      } catch (error: any) {
        lastError = error;
        const statusCode = error.response?.status;
        console.warn(`[Mode2Provider] Attempt ${attempt} failed: ${error.message} (HTTP ${statusCode || 'N/A'})`);
        if (attempt < maxAttempts) {
          await new Promise(r => setTimeout(r, 1500));
        }
      }
    }

    const errStatus = lastError?.response?.status ? `HTTP ${lastError.response.status}` : lastError?.message;
    throw new Error(`Failed to initialize session in Baileys: ${errStatus}. Ensure BAILEYS_URL (${baseUrl}) is active.`);
  }

  async fetchQr(sessionId: string): Promise<{ qrCode: string; status: 'qr_pending' | 'connected' | 'disconnected' }> {
    const baseUrl = getBaileysUrl();
    try {
      const response = await axios.get(`${baseUrl}/api/qr`, {
        params: { format: 'json', session: sessionId || 'default' },
        timeout: 4500,
        headers: { Accept: 'application/json' }
      });
      const data = response.data;
      if (data && data.connected && data.authenticated) {
        return { qrCode: '', status: 'connected' };
      }
      if (data && data.qr) {
        return { qrCode: data.qr, status: 'qr_pending' };
      }
      return { qrCode: '', status: 'qr_pending' };
    } catch (e: any) {
      return { qrCode: '', status: 'qr_pending' };
    }
  }

  async getStatus(sessionId: string): Promise<'qr_pending' | 'connected' | 'disconnected' | 'failed'> {
    const baseUrl = getBaileysUrl();
    try {
      const response = await axios.get(`${baseUrl}/api/status`, {
        params: { session: sessionId || 'default' },
        timeout: 5000,
        headers: { Accept: 'application/json' }
      });
      const data = response.data;
      if (data && data.connected) {
        return 'connected';
      }
      if (data && (data.status === 'QR_READY' || data.status === 'qr_ready')) {
        return 'qr_pending';
      }
      return 'disconnected';
    } catch (error: any) {
      console.warn(`[Mode2Provider] Failed to get status from ${baseUrl}:`, error.message);
      return 'disconnected';
    }
  }

  private formatPhoneNumber(phone: string): string {
    let clean = (phone || '').trim().replace(/[^0-9]/g, '');
    if (clean.length === 10 && /^[6-9]/.test(clean)) {
      clean = '91' + clean;
    }
    return clean;
  }

  async sendMessage(sessionId: string, to: string, message: string): Promise<{ success: boolean; error?: string }> {
    const baseUrl = getBaileysUrl();
    const targetSession = sessionId || 'default';
    const formattedTo = this.formatPhoneNumber(to);
    try {
      const response = await axios.post(`${baseUrl}/api/send-message`, {
        session: targetSession,
        number: formattedTo,
        message
      }, {
        params: { session: targetSession },
        timeout: 25000
      });
      return { success: Boolean(response.data.success) };
    } catch (error: any) {
      const errorMsg = error.response?.data?.error || error.message;
      return { success: false, error: errorMsg };
    }
  }

  async sendBulk(sessionId: string, list: { to: string; message: string }[]): Promise<Array<{ to: string; success: boolean }>> {
    const baseUrl = getBaileysUrl();
    const targetSession = sessionId || 'default';
    try {
      const response = await axios.post(`${baseUrl}/api/send-bulk`, {
        session: targetSession,
        numbers: list.map(item => this.formatPhoneNumber(item.to)),
        message: list[0]?.message || '',
        delayMs: 2000
      }, {
        params: { session: targetSession },
        timeout: 60000
      });
      
      const results = response.data.results || [];
      return list.map(item => {
        const formattedNum = this.formatPhoneNumber(item.to);
        const found = results.find((r: any) => r.number === formattedNum || r.number === item.to);
        return {
          to: item.to,
          success: found ? found.status === 'sent' : false
        };
      });
    } catch (error: any) {
      console.error(`[Mode2Provider] Bulk sending failed on ${baseUrl}:`, error.message);
      return list.map(item => ({ to: item.to, success: false }));
    }
  }

  private getMediaPayload(sessionId: string, to: string, base64OrUrl: string, caption?: string) {
    const isBase64 = base64OrUrl.startsWith('data:') || (!base64OrUrl.startsWith('http') && base64OrUrl.length > 200);
    const formattedTo = this.formatPhoneNumber(to);
    const targetSession = sessionId || 'default';
    return {
      session: targetSession,
      number: formattedTo,
      caption,
      ...(isBase64 ? { base64: base64OrUrl } : { path: base64OrUrl })
    };
  }

  async sendPhoto(sessionId: string, to: string, base64OrUrl: string, caption?: string): Promise<{ success: boolean; error?: string }> {
    const baseUrl = getBaileysUrl();
    const targetSession = sessionId || 'default';
    try {
      const response = await axios.post(
        `${baseUrl}/api/send-photo`,
        this.getMediaPayload(targetSession, to, base64OrUrl, caption),
        {
          params: { session: targetSession },
          timeout: 35000
        }
      );
      return { success: Boolean(response.data.success) };
    } catch (error: any) {
      const errorObj = error.response?.data?.error;
      const errorMsg = typeof errorObj === 'object'
        ? (errorObj?.message || JSON.stringify(errorObj))
        : (errorObj || error.response?.data?.message || error.message);
      return { success: false, error: String(errorMsg) };
    }
  }

  async sendVideo(sessionId: string, to: string, base64OrUrl: string, caption?: string): Promise<{ success: boolean; error?: string }> {
    const baseUrl = getBaileysUrl();
    const targetSession = sessionId || 'default';
    try {
      const response = await axios.post(
        `${baseUrl}/api/send-video`,
        this.getMediaPayload(targetSession, to, base64OrUrl, caption),
        {
          params: { session: targetSession },
          timeout: 45000
        }
      );
      return { success: Boolean(response.data.success) };
    } catch (error: any) {
      const errorObj = error.response?.data?.error;
      const errorMsg = typeof errorObj === 'object'
        ? (errorObj?.message || JSON.stringify(errorObj))
        : (errorObj || error.response?.data?.message || error.message);
      return { success: false, error: String(errorMsg) };
    }
  }

  async sendDocument(sessionId: string, to: string, base64OrUrl: string, filename?: string, caption?: string): Promise<{ success: boolean; error?: string }> {
    const baseUrl = getBaileysUrl();
    const targetSession = sessionId || 'default';
    try {
      const payload = {
        ...this.getMediaPayload(targetSession, to, base64OrUrl, caption),
        filename: filename || 'document.pdf'
      };
      const response = await axios.post(
        `${baseUrl}/api/send-document`,
        payload,
        {
          params: { session: targetSession },
          timeout: 45000
        }
      );
      return { success: Boolean(response.data.success) };
    } catch (error: any) {
      const errorObj = error.response?.data?.error;
      const errorMsg = typeof errorObj === 'object'
        ? (errorObj?.message || JSON.stringify(errorObj))
        : (errorObj || error.response?.data?.message || error.message);
      return { success: false, error: String(errorMsg) };
    }
  }

  async logoutSession(sessionId: string): Promise<void> {
    const baseUrl = getBaileysUrl();
    const targetSession = sessionId || 'default';
    try {
      await axios.post(
        `${baseUrl}/api/logout`,
        { session: targetSession },
        {
          params: { session: targetSession },
          timeout: 15000
        }
      );
      console.log(`[Mode2Provider] Baileys session '${sessionId}' logged out.`);
    } catch (error: any) {
      console.error(`[Mode2Provider] Failed to logout Baileys session '${sessionId}':`, error.message);
    }
  }
}
