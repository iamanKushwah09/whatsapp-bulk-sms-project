export interface IWhatsAppProvider {
  startSession(sessionId: string): Promise<{ qrCode: string }>;
  getStatus(sessionId: string): Promise<'qr_pending' | 'connected' | 'disconnected' | 'failed'>;
  sendMessage(sessionId: string, to: string, message: string): Promise<{ success: boolean; error?: string }>;
  sendBulk(sessionId: string, list: { to: string; message: string }[]): Promise<Array<{ to: string; success: boolean }>>;
  sendPhoto(sessionId: string, to: string, base64OrUrl: string, caption?: string): Promise<{ success: boolean; error?: string }>;
  sendVideo(sessionId: string, to: string, base64OrUrl: string, caption?: string): Promise<{ success: boolean; error?: string }>;
  sendDocument(sessionId: string, to: string, base64OrUrl: string, filename?: string, caption?: string): Promise<{ success: boolean; error?: string }>;
  logoutSession(sessionId: string): Promise<void>;
  fetchQr?(sessionId: string): Promise<{ qrCode: string; status?: 'qr_pending' | 'connected' | 'disconnected' }>;
  sendTemplate?(
    sessionId: string,
    to: string,
    templateName: string,
    languageCode: string,
    components?: any[],
    options?: { isMarketingMessagesApi?: boolean; messageActivitySharing?: boolean }
  ): Promise<{ success: boolean; error?: string }>;
  uploadMedia?(
    sessionId: string,
    base64Data: string,
    filename?: string,
    mimeType?: string
  ): Promise<{ id?: string; error?: string }>;
}

