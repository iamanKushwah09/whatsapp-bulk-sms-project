import { InstanceDto } from '@api/dto/instance.dto';
import { SendTextDto } from '@api/dto/sendMessage.dto';
import { instanceController, sendMessageController, waMonitor } from '@api/server.module';
import { Integration } from '@api/types/wa.types';
import { Logger } from '@config/logger.config';
import { Request, Response, Router } from 'express';

const logger = new Logger('SimpleApiRouter');

// Default instance name for simplified API
const DEFAULT_INSTANCE = process.env.SIMPLE_API_INSTANCE_NAME || 'default';

// Optional API key for simple API protection
const SIMPLE_API_KEY = process.env.SIMPLE_API_KEY || '';

/**
 * Middleware: Simple API key authentication (optional)
 * If SIMPLE_API_KEY env var is set, requires x-api-key header
 */
function simpleAuthGuard(req: Request, res: Response, next: Function) {
  if (!SIMPLE_API_KEY) {
    return next();
  }

  const key = req.get('x-api-key') || req.get('apikey');
  if (key !== SIMPLE_API_KEY) {
    return res.status(401).json({
      status: 'error',
      message: 'Invalid or missing API key. Provide x-api-key header.',
    });
  }

  next();
}

/**
 * Checks if the default instance exists in memory or database.
 * If an old instance with a different integration (e.g. EVOLUTION) exists, it deletes it.
 */
async function ensureInstance(): Promise<boolean> {
  const existing = waMonitor.waInstances[DEFAULT_INSTANCE];
  if (existing) {
    const currentIntegration = existing.instance?.integration || existing.integration;
    if (currentIntegration && currentIntegration !== Integration.WHATSAPP_BAILEYS) {
      logger.warn(`Instance ${DEFAULT_INSTANCE} has integration '${currentIntegration}'. Deleting to recreate with '${Integration.WHATSAPP_BAILEYS}'...`);
      try {
        await instanceController.deleteInstance({ instanceName: DEFAULT_INSTANCE } as InstanceDto);
      } catch (e) {
        logger.error('Error deleting old non-baileys instance: ' + e);
      }
      return false;
    }
    return true;
  }
  return false;
}

/**
 * Creates the default instance if it doesn't exist
 */
async function createDefaultInstance(): Promise<any> {
  const instanceData: InstanceDto = {
    instanceName: DEFAULT_INSTANCE,
    integration: Integration.WHATSAPP_BAILEYS,
    qrcode: true,
  };

  return await instanceController.createInstance(instanceData);
}

/**
 * Gets profile information from the connected WhatsApp instance
 */
async function getProfileInfo() {
  const instance = waMonitor.waInstances[DEFAULT_INSTANCE];
  if (!instance) return null;

  const state = instance.connectionStatus?.state;
  if (state !== 'open') return null;

  let profileName: string | null = null;
  let number: string | null = null;

  // Get profile name
  if (typeof instance.getProfileName === 'function') {
    try {
      profileName = await instance.getProfileName();
    } catch (e) {
      logger.error('Error getting profile name: ' + e);
    }
  }

  // Fall back to instance stored data
  if (!profileName) {
    profileName = instance.instance?.profileName || instance.instance?.name || null;
  }

  // Get phone number from wuid (format: 919876543210@s.whatsapp.net)
  if (instance.instance?.wuid) {
    number = instance.instance.wuid.split('@')[0];
  } else if (instance.instance?.number) {
    number = instance.instance.number;
  }

  return { name: profileName, number };
}

export class SimpleApiRouter {
  public readonly router: Router = Router();

  constructor() {
    this.router.use(simpleAuthGuard);

    // ─────────────────────────────────────────────
    // GET /api/qr & GET /api/connect
    // Returns QR code if not logged in, or user info if logged in
    // ─────────────────────────────────────────────
    this.router.get('/qr', this.handleQrConnect.bind(this));
    this.router.get('/connect', this.handleQrConnect.bind(this));

    // ─────────────────────────────────────────────
    // GET /api/status
    // Check connection status
    // ─────────────────────────────────────────────
    this.router.get('/status', this.handleStatus.bind(this));

    // ─────────────────────────────────────────────
    // POST /api/send-message
    // Send a single text message
    // ─────────────────────────────────────────────
    this.router.post('/send-message', this.handleSendMessage.bind(this));

    // ─────────────────────────────────────────────
    // POST /api/send-bulk
    // Send bulk messages with optional delay
    // ─────────────────────────────────────────────
    this.router.post('/send-bulk', this.handleSendBulk.bind(this));

    // ─────────────────────────────────────────────
    // POST /api/logout
    // Logout from WhatsApp
    // ─────────────────────────────────────────────
    this.router.post('/logout', this.handleLogout.bind(this));
  }

  /**
   * QR / Connect handler
   * - If no instance exists → create one and return QR
   * - If instance is connected (open) → return user's profile name & number
   * - If instance is connecting → return existing QR code
   * - If instance is closed → reconnect and return new QR
   */
  private async handleQrConnect(req: Request, res: Response) {
    try {
      const exists = await ensureInstance();

      if (!exists) {
        // First time: create instance (auto generates QR)
        logger.info('Creating default instance for QR code generation');
        const result = await createDefaultInstance();

        return res.status(200).json({
          status: 'qr',
          message: 'Scan the QR code to login to WhatsApp',
          qrcode: result?.qrcode || null,
        });
      }

      const instance = waMonitor.waInstances[DEFAULT_INSTANCE];
      const state = instance?.connectionStatus?.state;

      if (state === 'open') {
        // Already connected — return user profile info
        const profile = await getProfileInfo();
        return res.status(200).json({
          status: 'connected',
          message: 'WhatsApp is already connected',
          user: profile,
        });
      }

      if (state === 'connecting') {
        // Connection in progress — return existing QR
        return res.status(200).json({
          status: 'qr',
          message: 'Scan the QR code to login to WhatsApp',
          qrcode: instance.qrCode || null,
        });
      }

      // State is 'close' — reconnect
      const connectResult = await instanceController.connectToWhatsapp({
        instanceName: DEFAULT_INSTANCE,
      });

      // Determine response based on what we got back
      if (connectResult?.instance?.state === 'open') {
        const profile = await getProfileInfo();
        return res.status(200).json({
          status: 'connected',
          message: 'WhatsApp is already connected',
          user: profile,
        });
      }

      return res.status(200).json({
        status: 'qr',
        message: 'Scan the QR code to login to WhatsApp',
        qrcode: connectResult?.pairingCode ? connectResult : connectResult || null,
      });
    } catch (error) {
      logger.error('QR/Connect error: ' + error);
      return res.status(500).json({
        status: 'error',
        message: error?.message || 'Failed to generate QR code',
      });
    }
  }

  /**
   * Status handler — returns current connection status
   */
  private async handleStatus(req: Request, res: Response) {
    try {
      const exists = await ensureInstance();

      if (!exists) {
        return res.status(200).json({
          status: 'disconnected',
          message: 'No instance found. Hit /api/qr first to create one.',
          instance: DEFAULT_INSTANCE,
          state: 'close',
        });
      }

      const instance = waMonitor.waInstances[DEFAULT_INSTANCE];
      const state = instance?.connectionStatus?.state || 'close';

      const response: any = {
        status: state === 'open' ? 'connected' : 'disconnected',
        instance: DEFAULT_INSTANCE,
        state,
      };

      if (state === 'open') {
        const profile = await getProfileInfo();
        response.user = profile;
      }

      return res.status(200).json(response);
    } catch (error) {
      logger.error('Status error: ' + error);
      return res.status(500).json({
        status: 'error',
        message: error?.message || 'Failed to check status',
      });
    }
  }

  /**
   * Send single message handler
   * Body: { "number": "917078349941", "message": "Hello from API!" }
   */
  private async handleSendMessage(req: Request, res: Response) {
    try {
      const { number, message } = req.body;

      if (!number || !message) {
        return res.status(400).json({
          status: 'error',
          message: 'Both "number" and "message" are required',
        });
      }

      // Check connection
      const exists = await ensureInstance();
      if (!exists) {
        return res.status(400).json({
          status: 'error',
          message: 'No instance found. Hit /api/qr first to connect.',
        });
      }

      const instance = waMonitor.waInstances[DEFAULT_INSTANCE];
      const state = instance?.connectionStatus?.state;

      if (state !== 'open') {
        return res.status(400).json({
          status: 'error',
          message: 'WhatsApp is not connected. Current state: ' + state,
        });
      }

      // Format number: add @s.whatsapp.net suffix
      const formattedNumber = number.replace(/\D/g, '');
      const jid = `${formattedNumber}@s.whatsapp.net`;

      const sendData: SendTextDto = {
        number: jid,
        text: message,
      };

      const result = await sendMessageController.sendText({ instanceName: DEFAULT_INSTANCE } as InstanceDto, sendData);

      return res.status(200).json({
        status: 'success',
        message: 'Message sent successfully',
        number: formattedNumber,
        result,
      });
    } catch (error) {
      logger.error('Send message error: ' + error);
      return res.status(500).json({
        status: 'error',
        message: error?.message || 'Failed to send message',
      });
    }
  }

  /**
   * Send bulk messages handler
   * Body: { "numbers": ["919876543210", "919876543211"], "message": "Bulk!", "delayMs": 2000 }
   */
  private async handleSendBulk(req: Request, res: Response) {
    try {
      const { numbers, message, delayMs } = req.body;

      if (!numbers || !Array.isArray(numbers) || numbers.length === 0) {
        return res.status(400).json({
          status: 'error',
          message: '"numbers" must be a non-empty array',
        });
      }

      if (!message) {
        return res.status(400).json({
          status: 'error',
          message: '"message" is required',
        });
      }

      // Check connection
      const exists = await ensureInstance();
      if (!exists) {
        return res.status(400).json({
          status: 'error',
          message: 'No instance found. Hit /api/qr first to connect.',
        });
      }

      const instance = waMonitor.waInstances[DEFAULT_INSTANCE];
      const state = instance?.connectionStatus?.state;

      if (state !== 'open') {
        return res.status(400).json({
          status: 'error',
          message: 'WhatsApp is not connected. Current state: ' + state,
        });
      }

      const delay = typeof delayMs === 'number' && delayMs > 0 ? delayMs : 1000;
      const results: Array<{ number: string; status: string; error?: string }> = [];

      for (let i = 0; i < numbers.length; i++) {
        const num = String(numbers[i]).replace(/\D/g, '');
        const jid = `${num}@s.whatsapp.net`;

        try {
          await sendMessageController.sendText(
            { instanceName: DEFAULT_INSTANCE } as InstanceDto,
            { number: jid, text: message } as SendTextDto,
          );

          results.push({ number: num, status: 'sent' });
          logger.info(`Bulk message sent to ${num} (${i + 1}/${numbers.length})`);
        } catch (err) {
          results.push({ number: num, status: 'failed', error: err?.message || 'Unknown error' });
          logger.error(`Bulk message failed for ${num}: ${err}`);
        }

        // Delay between messages (except after last one)
        if (i < numbers.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }

      const sentCount = results.filter((r) => r.status === 'sent').length;
      const failedCount = results.filter((r) => r.status === 'failed').length;

      return res.status(200).json({
        status: 'success',
        message: `Bulk send complete: ${sentCount} sent, ${failedCount} failed`,
        totalNumbers: numbers.length,
        sent: sentCount,
        failed: failedCount,
        delayMs: delay,
        results,
      });
    } catch (error) {
      logger.error('Send bulk error: ' + error);
      return res.status(500).json({
        status: 'error',
        message: error?.message || 'Failed to send bulk messages',
      });
    }
  }

  /**
   * Logout handler — disconnects WhatsApp session
   */
  private async handleLogout(req: Request, res: Response) {
    try {
      const exists = await ensureInstance();

      if (!exists) {
        return res.status(400).json({
          status: 'error',
          message: 'No instance found. Nothing to logout from.',
        });
      }

      const instance = waMonitor.waInstances[DEFAULT_INSTANCE];
      const state = instance?.connectionStatus?.state;

      if (state === 'close') {
        return res.status(400).json({
          status: 'error',
          message: 'WhatsApp is already disconnected.',
        });
      }

      const result = await instanceController.logout({
        instanceName: DEFAULT_INSTANCE,
      } as InstanceDto);

      return res.status(200).json({
        status: 'success',
        message: 'Successfully logged out from WhatsApp',
        result,
      });
    } catch (error) {
      logger.error('Logout error: ' + error);
      return res.status(500).json({
        status: 'error',
        message: error?.message || 'Failed to logout',
      });
    }
  }
}
