/*
 * Copyright 2026 WPPConnect Team
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { Request, Response } from 'express';
import QRCode from 'qrcode';

import CreateSessionUtil from '../util/createSessionUtil';
import { contactToArray, getUserInfo } from '../util/functions';
import { clientsArray, eventEmitter } from '../util/sessionUtil';
import {
  sendMessage,
  sendImage,
  sendVideo,
  sendFile,
} from './messageController';
import { logOutSession } from './sessionController';

const getSessionUtil = () => new CreateSessionUtil();
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * GET /api/frontend/qr
 * - If connected: returns JSON { connected: true, authenticated: true, message: "Session is already authenticated", name, number, user }
 * - If disconnected: waits for QR code generation and returns PNG QR Image
 */
export async function getFrontendQr(req: Request, res: Response): Promise<any> {
  try {
    const session =
      (req.query.session as string) ||
      (req.body.session as string) ||
      (req.params as any).session ||
      'default';

    req.session = session;
    let client = clientsArray[session] as any;

    // 1. Check if client exists and is connected
    let isConn = false;
    if (client && typeof client.isConnected === 'function') {
      try {
        isConn = await Promise.race([
          client.isConnected(),
          new Promise<boolean>((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000))
        ]);
        if (isConn) {
          const userInfo = await Promise.race([
            getUserInfo(client),
            new Promise<any>((_, reject) => setTimeout(() => reject(new Error('timeout')), 2000))
          ]).catch(() => null);
          return res.status(200).json({
            connected: true,
            authenticated: true,
            message: 'Session is already authenticated',
            session,
            name: userInfo?.name || null,
            number: userInfo?.number || null,
            user: userInfo?.user || null,
          });
        }
      } catch (err) {
        // Session not connected yet
      }
    }

    // 2. If client is not connected and does not have active fresh QR code, reinitialize session
    const isBrowserDead = client && (
      (client.browser && typeof client.browser.isConnected === 'function' && !client.browser.isConnected()) ||
      (client.page && typeof client.page.isClosed === 'function' && client.page.isClosed())
    );
    const isStaleInitializing = client && (client.status === 'INITIALIZING' || client.status === 'QR_PENDING' || client.status === 'STARTING') && client.initTimestamp && (Date.now() - client.initTimestamp > 120000);
    const isTerminated = client && (client.status === 'CLOSED' || client.status === 'DISCONNECTED');

    if (!isConn && (!client || isTerminated || isStaleInitializing || isBrowserDead)) {
      if (client && (isTerminated || isStaleInitializing || isBrowserDead)) {
        try {
          if (typeof client.close === 'function') await client.close();
        } catch (e) {}
        delete clientsArray[session];
      }
      if (!clientsArray[session]) {
        getSessionUtil().opendata(req, session);
        client = clientsArray[session] as any;
        if (client) {
          client.initTimestamp = Date.now();
        }
      }
    }

    const isJsonRequest = req.query.format === 'json' || req.headers.accept?.includes('application/json');

    const generateCrispQr = async (targetQrCode?: string, targetUrlCode?: string): Promise<string> => {
      // 1. Prioritize authentic data:image base64 directly from WhatsApp Web canvas
      if (typeof targetQrCode === 'string' && targetQrCode.startsWith('data:image')) {
        return targetQrCode;
      }
      if (typeof client?.qrcode === 'string' && client.qrcode.startsWith('data:image')) {
        return client.qrcode;
      }

      // 2. Fallback to generating crisp QR from raw urlCode
      const rawCode = targetUrlCode || client?.urlcode || targetQrCode || client?.qrcode || '';
      const cleanCode = typeof rawCode === 'string'
        ? rawCode.replace(/^https:\/\/wa\.me\/settings\/linked_devices#/, '').trim()
        : '';

      if (cleanCode && !cleanCode.startsWith('data:image')) {
        return await QRCode.toDataURL(cleanCode, {
          scale: 6,
          width: 500,
          margin: 4,
          color: {
            dark: '#000000',
            light: '#ffffff',
          },
        });
      }

      return '';
    };

    // Helper to send PNG buffer with solid white background
    const sendPngResponse = async (targetQrCode?: string, targetUrlCode?: string) => {
      const base64 = await generateCrispQr(targetQrCode, targetUrlCode);
      const rawBase64 = base64.replace(/^data:image\/(png|jpeg|jpg);base64,/, '');
      const imgBuffer = Buffer.from(rawBase64, 'base64');
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Content-Length': imgBuffer.length,
      });
      return res.end(imgBuffer);
    };

    const sendJsonResponse = async (targetQrCode?: string, targetUrlCode?: string) => {
      const base64 = await generateCrispQr(targetQrCode, targetUrlCode);
      const rawUrl = targetUrlCode || client?.urlcode || targetQrCode || '';
      const cleanUrl = typeof rawUrl === 'string' ? rawUrl.replace(/^https:\/\/wa\.me\/settings\/linked_devices#/, '') : '';
      return res.status(200).json({
        connected: false,
        status: 'QRCODE',
        qrcode: base64,
        urlcode: cleanUrl,
        session
      });
    };

    // 3. If QR is already ready and fresh (< 25s old)
    const isQrFresh = client?.qrTimestamp && (Date.now() - client.qrTimestamp < 25000);
    if ((client?.qrcode || client?.urlcode) && isQrFresh) {
      return isJsonRequest
        ? await sendJsonResponse(client.qrcode, client.urlcode)
        : await sendPngResponse(client.qrcode, client.urlcode);
    }

    // 4. Wait for QR code to be generated by browser (up to 10s)
    return new Promise((resolve) => {
      let resolved = false;

      const qrHandler = async (qrCode: string, urlCode: string) => {
        if (resolved) return;
        resolved = true;
        clearTimeout(timer);
        try {
          if (isJsonRequest) {
            resolve(await sendJsonResponse(qrCode, urlCode));
          } else {
            resolve(await sendPngResponse(qrCode, urlCode));
          }
        } catch (e) {
          resolve(res.status(500).json({ error: 'Failed to render QR PNG' }));
        }
      };

      const timer = setTimeout(() => {
        if (resolved) return;
        resolved = true;
        eventEmitter.removeListener(`qrcode-${session}`, qrHandler);
        if (client?.qrcode || client?.urlcode) {
          if (isJsonRequest) {
            sendJsonResponse(client.qrcode, client.urlcode).then(() => resolve(true));
          } else {
            sendPngResponse(client.qrcode, client.urlcode).then(() => resolve(true));
          }
        } else {
          resolve(
            res.status(200).json({
              status: client?.status || 'INITIALIZING',
              message: 'QRCode is being generated by Chromium, please retry...',
              session
            })
          );
        }
      }, 10000);

      eventEmitter.once(`qrcode-${session}`, qrHandler);
    });
  } catch (error: any) {
    req.logger?.error(error);
    return res.status(500).json({
      connected: false,
      authenticated: false,
      message: 'Failed to retrieve QR code',
      error: error.message || error,
    });
  }
}

/**
 * GET /api/frontend/status
 * Returns connection status along with connected user name and number
 */
export async function getFrontendStatus(
  req: Request,
  res: Response
): Promise<any> {
  try {
    const session =
      (req.query.session as string) ||
      (req.body.session as string) ||
      (req.params as any).session ||
      'default';

    const client = clientsArray[session] as any;
    if (!client) {
      return res.status(200).json({
        connected: false,
        status: 'DISCONNECTED',
        session,
        name: null,
        number: null,
        user: null,
      });
    }

    req.client = client;
    let isConn = false;
    try {
      if (typeof client.isConnected === 'function') {
        isConn = await Promise.race([
          client.isConnected(),
          new Promise<boolean>((_, reject) => setTimeout(() => reject(new Error('timeout')), 2500))
        ]);
      }
    } catch (e) {}

    if (isConn) {
      const userInfo = await Promise.race([
        getUserInfo(client),
        new Promise<any>((_, reject) => setTimeout(() => reject(new Error('timeout')), 1500))
      ]).catch(() => null);
      return res.status(200).json({
        connected: true,
        status: 'CONNECTED',
        session,
        name: userInfo?.name || null,
        number: userInfo?.number || null,
        user: userInfo?.user || null,
      });
    } else {
      const isBrowserDead = client && (
        (client.browser && typeof client.browser.isConnected === 'function' && !client.browser.isConnected()) ||
        (client.page && typeof client.page.isClosed === 'function' && client.page.isClosed())
      );
      if (isBrowserDead || client.status === 'CLOSED' || client.status === 'DISCONNECTED') {
        delete clientsArray[session];
        return res.status(200).json({
          connected: false,
          status: 'DISCONNECTED',
          session,
          name: null,
          number: null,
          user: null,
        });
      }
      return res.status(200).json({
        connected: false,
        status: client.qrcode
          ? 'QRCODE'
          : client.status === 'QRCODE'
          ? 'QRCODE'
          : 'QR_PENDING',
        session,
        name: null,
        number: null,
        user: null,
      });
    }
  } catch (error: any) {
    req.logger?.error(error);
    return res.status(500).json({
      connected: false,
      status: 'ERROR',
      error: error.message || error,
    });
  }
}

/**
 * POST /api/frontend/send-bulk
 * Sends bulk messages by internally delegating each message sending to WPPConnect built-in sendMessage controller
 */
export async function sendBulkMessages(
  req: Request,
  res: Response
): Promise<any> {
  try {
    const session =
      (req.body.session as string) ||
      (req.query.session as string) ||
      'default';

    const client = clientsArray[session] as any;

    if (!client) {
      return res.status(400).json({
        success: false,
        message: `Session '${session}' is not active. Please hit /api/frontend/qr first.`,
      });
    }

    try {
      const isConn = await client.isConnected();
      if (!isConn) {
        return res.status(400).json({
          success: false,
          message: `Session '${session}' is not connected to WhatsApp. Please scan QR code first.`,
        });
      }
    } catch (e) {
      return res.status(400).json({
        success: false,
        message: `Session '${session}' connection check failed. Please scan QR code first.`,
      });
    }

    req.client = client;
    const delayMs = parseInt(req.body.delayMs) || 2000;
    const items: Array<{ phone: string; message: string }> = [];

    const rawPhones =
      req.body.numbers || req.body.phones || req.body.number || req.body.phone;

    if (Array.isArray(req.body.messages)) {
      for (const item of req.body.messages) {
        const p = item.phone || item.number;
        if (p && item.message) {
          items.push({ phone: p, message: item.message });
        }
      }
    } else if (
      (Array.isArray(rawPhones) || typeof rawPhones === 'string') &&
      req.body.message
    ) {
      const phones = Array.isArray(rawPhones) ? rawPhones : [rawPhones];
      for (const p of phones) {
        items.push({ phone: p, message: req.body.message });
      }
    }

    if (items.length === 0) {
      return res.status(400).json({
        success: false,
        message:
          'No valid messages or recipients provided. Pass "numbers": [...] or "phones": [...] or "messages": [{ "number": "...", "message": "..." }].',
      });
    }

    const results: any[] = [];
    let sentCount = 0;
    let failedCount = 0;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const targetPhoneArr = contactToArray(item.phone);

      // Create synthetic req/res context to delegate to WPPConnect's built-in sendMessage
      let sentResultData: any = null;
      let sentErrorData: any = null;

      const mockReq = Object.assign({}, req, {
        client,
        io: (req as any).io || { emit: () => {} },
        logger: req.logger || console,
        body: {
          phone: targetPhoneArr,
          message: item.message,
          options: req.body.options || {},
        },
      }) as Request;

      const mockRes = {
        status: (code: number) => ({
          json: (data: any) => {
            if (code >= 200 && code < 300) {
              sentResultData = data;
            } else {
              sentErrorData = data;
            }
          },
        }),
      } as unknown as Response;

      try {
        await sendMessage(mockReq, mockRes);
        if (sentResultData) {
          sentCount++;
          results.push({
            phone: item.phone,
            status: 'SENT',
            result: sentResultData,
          });
        } else {
          failedCount++;
          results.push({
            phone: item.phone,
            status: 'FAILED',
            error: sentErrorData || 'Error in sendMessage',
          });
        }
      } catch (err: any) {
        failedCount++;
        results.push({
          phone: item.phone,
          status: 'FAILED',
          error: err.message || err,
        });
      }

      if (i < items.length - 1 && delayMs > 0) {
        await sleep(delayMs);
      }
    }

    return res.status(200).json({
      success: true,
      total: items.length,
      sentCount,
      failedCount,
      results,
    });
  } catch (error: any) {
    req.logger?.error(error);
    return res.status(500).json({
      success: false,
      message: 'Error sending bulk messages',
      error: error.message || error,
    });
  }
}

/**
 * POST /api/send-message
 * Sends a single message to a phone number
 */
export async function sendSingleMessage(
  req: Request,
  res: Response
): Promise<any> {
  try {
    const session =
      (req.body.session as string) ||
      (req.query.session as string) ||
      'default';

    const client = clientsArray[session] as any;

    if (!client) {
      return res.status(400).json({
        success: false,
        message: `Session '${session}' is not active. Please hit /api/qr or /api/connect first.`,
      });
    }

    try {
      const isConn = await client.isConnected();
      if (!isConn) {
        return res.status(400).json({
          success: false,
          message: `Session '${session}' is not connected to WhatsApp. Please scan QR code first.`,
        });
      }
    } catch (e) {
      return res.status(400).json({
        success: false,
        message: `Session '${session}' connection check failed. Please scan QR code first.`,
      });
    }

    const phone = req.body.phone || req.body.number;
    const message = req.body.message;

    if (!phone || !message) {
      return res.status(400).json({
        success: false,
        message: 'Pass "number" (or "phone") and "message" in request body.',
      });
    }

    const targetPhoneArr = contactToArray(phone);

    let sentResultData: any = null;
    let sentErrorData: any = null;

    const mockReq = Object.assign({}, req, {
      client,
      io: (req as any).io || { emit: () => {} },
      logger: req.logger || console,
      body: {
        phone: targetPhoneArr,
        message: message,
        options: req.body.options || {},
      },
    }) as Request;

    const mockRes = {
      status: (code: number) => ({
        json: (data: any) => {
          if (code >= 200 && code < 300) {
            sentResultData = data;
          } else {
            sentErrorData = data;
          }
        },
      }),
    } as unknown as Response;

    await sendMessage(mockReq, mockRes);

    if (sentResultData) {
      return res.status(200).json({
        success: true,
        status: 'SENT',
        result: sentResultData,
      });
    } else {
      return res.status(400).json({
        success: false,
        status: 'FAILED',
        error: sentErrorData || 'Error sending message',
      });
    }
  } catch (error: any) {
    req.logger?.error(error);
    return res.status(500).json({
      success: false,
      message: 'Error sending message',
      error: error.message || error,
    });
  }
}

/**
 * POST /api/logout
 * Logs out the specified session
 */
export async function logoutFrontendSession(
  req: Request,
  res: Response
): Promise<any> {
  try {
    const session =
      (req.body.session as string) ||
      (req.query.session as string) ||
      (req.params as any).session ||
      'default';

    req.session = session;
    const client = clientsArray[session] as any;

    if (!client) {
      return res.status(200).json({
        success: true,
        message: `Session '${session}' is already logged out or not active.`,
      });
    }

    req.client = client;
    return await logOutSession(req, res);
  } catch (error: any) {
    req.logger?.error(error);
    return res.status(500).json({
      success: false,
      message: 'Failed to logout session',
      error: error.message || error,
    });
  }
}

/**
 * POST /api/send-photo
 * POST /api/send-image
 * Sends a photo/image to a phone number or group
 */
export async function sendFrontendPhoto(
  req: Request,
  res: Response
): Promise<any> {
  try {
    const session =
      (req.body.session as string) ||
      (req.query.session as string) ||
      (req.params as any).session ||
      'default';

    const client = clientsArray[session] as any;

    if (!client) {
      return res.status(400).json({
        success: false,
        message: `Session '${session}' is not active. Please hit /api/qr or /api/connect first.`,
      });
    }

    try {
      const isConn = await client.isConnected();
      if (!isConn) {
        return res.status(400).json({
          success: false,
          message: `Session '${session}' is not connected to WhatsApp. Please scan QR code first.`,
        });
      }
    } catch (e) {
      return res.status(400).json({
        success: false,
        message: `Session '${session}' connection check failed. Please scan QR code first.`,
      });
    }

    const phone = req.body.phone || req.body.number;
    const reqFiles = (req as any).files;
    const uploadedFile =
      req.file ||
      (Array.isArray(reqFiles) && reqFiles.length > 0 ? reqFiles[0] : null);
    const path =
      req.body.path ||
      req.body.url ||
      req.body.base64 ||
      req.body.paths ||
      req.body.urls ||
      req.body.media ||
      req.body.files ||
      req.body.images;

    if (!phone || (!path && !uploadedFile)) {
      return res.status(400).json({
        success: false,
        message:
          'Pass "number" (or "phone") and image file(s), "path", "paths", "url", or "base64" in request.',
      });
    }

    const targetPhoneArr = contactToArray(
      phone,
      req.body.isGroup,
      req.body.isNewsletter,
      req.body.isLid
    );

    let sentResultData: any = null;
    let sentErrorData: any = null;

    const mockReq = Object.assign({}, req, {
      client,
      file: uploadedFile,
      files: reqFiles,
      io: (req as any).io || { emit: () => {} },
      logger: req.logger || console,
      body: {
        ...req.body,
        phone: targetPhoneArr,
      },
    }) as Request;

    const mockRes = {
      status: (code: number) => ({
        json: (data: any) => {
          if (code >= 200 && code < 300) {
            sentResultData = data;
          } else {
            sentErrorData = data;
          }
        },
        send: (data: any) => {
          sentErrorData = data;
        },
      }),
    } as unknown as Response;

    await sendImage(mockReq, mockRes);

    if (sentResultData) {
      return res.status(200).json({
        success: true,
        status: 'SENT',
        result: sentResultData,
      });
    } else {
      return res.status(400).json({
        success: false,
        status: 'FAILED',
        error: sentErrorData || 'Error sending image',
      });
    }
  } catch (error: any) {
    req.logger?.error(error);
    return res.status(500).json({
      success: false,
      message: 'Error sending photo/image',
      error: error.message || error,
    });
  }
}

/**
 * POST /api/send-video
 * Sends a video to a phone number or group
 */
export async function sendFrontendVideo(
  req: Request,
  res: Response
): Promise<any> {
  try {
    const session =
      (req.body.session as string) ||
      (req.query.session as string) ||
      (req.params as any).session ||
      'default';

    const client = clientsArray[session] as any;

    if (!client) {
      return res.status(400).json({
        success: false,
        message: `Session '${session}' is not active. Please hit /api/qr or /api/connect first.`,
      });
    }

    try {
      const isConn = await client.isConnected();
      if (!isConn) {
        return res.status(400).json({
          success: false,
          message: `Session '${session}' is not connected to WhatsApp. Please scan QR code first.`,
        });
      }
    } catch (e) {
      return res.status(400).json({
        success: false,
        message: `Session '${session}' connection check failed. Please scan QR code first.`,
      });
    }

    const phone = req.body.phone || req.body.number;
    const reqFiles = (req as any).files;
    const uploadedFile =
      req.file ||
      (Array.isArray(reqFiles) && reqFiles.length > 0 ? reqFiles[0] : null);
    const path =
      req.body.path ||
      req.body.url ||
      req.body.base64 ||
      req.body.paths ||
      req.body.urls ||
      req.body.media ||
      req.body.files ||
      req.body.videos;

    if (!phone || (!path && !uploadedFile)) {
      return res.status(400).json({
        success: false,
        message:
          'Pass "number" (or "phone") and video file(s), "path", "paths", "url", or "base64" in request.',
      });
    }

    const targetPhoneArr = contactToArray(
      phone,
      req.body.isGroup,
      req.body.isNewsletter,
      req.body.isLid
    );

    let sentResultData: any = null;
    let sentErrorData: any = null;

    const mockReq = Object.assign({}, req, {
      client,
      file: uploadedFile,
      files: reqFiles,
      io: (req as any).io || { emit: () => {} },
      logger: req.logger || console,
      body: {
        ...req.body,
        phone: targetPhoneArr,
      },
    }) as Request;

    const mockRes = {
      status: (code: number) => ({
        json: (data: any) => {
          if (code >= 200 && code < 300) {
            sentResultData = data;
          } else {
            sentErrorData = data;
          }
        },
        send: (data: any) => {
          sentErrorData = data;
        },
      }),
    } as unknown as Response;

    await sendVideo(mockReq, mockRes);

    if (sentResultData) {
      return res.status(200).json({
        success: true,
        status: 'SENT',
        result: sentResultData,
      });
    } else {
      return res.status(400).json({
        success: false,
        status: 'FAILED',
        error: sentErrorData || 'Error sending video',
      });
    }
  } catch (error: any) {
    req.logger?.error(error);
    return res.status(500).json({
      success: false,
      message: 'Error sending video',
      error: error.message || error,
    });
  }
}

/**
 * POST /api/send-file
 * POST /api/send-document
 * Sends a file or document (PDF, Excel, CSV, Word, ZIP, etc.) to a phone number or group
 */
export async function sendFrontendFile(
  req: Request,
  res: Response
): Promise<any> {
  try {
    const session =
      (req.body.session as string) ||
      (req.query.session as string) ||
      (req.params as any).session ||
      'default';

    const client = clientsArray[session] as any;

    if (!client) {
      return res.status(400).json({
        success: false,
        message: `Session '${session}' is not active. Please hit /api/qr or /api/connect first.`,
      });
    }

    try {
      const isConn = await client.isConnected();
      if (!isConn) {
        return res.status(400).json({
          success: false,
          message: `Session '${session}' is not connected to WhatsApp. Please scan QR code first.`,
        });
      }
    } catch (e) {
      return res.status(400).json({
        success: false,
        message: `Session '${session}' connection check failed. Please scan QR code first.`,
      });
    }

    const phone = req.body.phone || req.body.number;
    const reqFiles = (req as any).files;
    const uploadedFile =
      req.file ||
      (Array.isArray(reqFiles) && reqFiles.length > 0 ? reqFiles[0] : null);
    const path =
      req.body.path ||
      req.body.url ||
      req.body.base64 ||
      req.body.paths ||
      req.body.urls ||
      req.body.media ||
      req.body.files ||
      req.body.documents;

    if (!phone || (!path && !uploadedFile)) {
      return res.status(400).json({
        success: false,
        message:
          'Pass "number" (or "phone") and file(s), "path", "paths", "url", or "base64" in request.',
      });
    }

    const targetPhoneArr = contactToArray(
      phone,
      req.body.isGroup,
      req.body.isNewsletter,
      req.body.isLid
    );

    let sentResultData: any = null;
    let sentErrorData: any = null;

    const mockReq = Object.assign({}, req, {
      client,
      file: uploadedFile,
      files: reqFiles,
      io: (req as any).io || { emit: () => {} },
      logger: req.logger || console,
      body: {
        ...req.body,
        phone: targetPhoneArr,
        filename: req.body.filename || uploadedFile?.originalname || 'file',
        caption: req.body.caption || req.body.message || '',
      },
    }) as Request;

    const mockRes = {
      status: (code: number) => ({
        json: (data: any) => {
          if (code >= 200 && code < 300) {
            sentResultData = data;
          } else {
            sentErrorData = data;
          }
        },
        send: (data: any) => {
          sentErrorData = data;
        },
      }),
    } as unknown as Response;

    await sendFile(mockReq, mockRes);

    if (sentResultData) {
      return res.status(200).json({
        success: true,
        status: 'SENT',
        result: sentResultData,
      });
    } else {
      return res.status(400).json({
        success: false,
        status: 'FAILED',
        error: sentErrorData || 'Error sending file',
      });
    }
  } catch (error: any) {
    req.logger?.error(error);
    return res.status(500).json({
      success: false,
      message: 'Error sending file/document',
      error: error.message || error,
    });
  }
}
