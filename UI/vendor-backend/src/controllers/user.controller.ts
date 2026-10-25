import { Response } from 'express';
import axios from 'axios';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { getDbPool, isFallback, fallbackDb } from '../db/connection';
import { VendorAuthenticatedRequest } from '../middleware/rbac.middleware';
import { ModeRegistry } from '../providers/ModeRegistry';
import { processBulkSendJob } from '../queue/bulkQueue';
import { getCachedLicense, isModeAllowed, performPhoneHomeCheck } from '../services/phoneHome.service';

export async function userLogin(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    let userRecord: any = null;

    if (isFallback()) {
      userRecord = fallbackDb.users.find(u => u.email === email);
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [rows]: any = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
        if (rows.length > 0) userRecord = rows[0];
      }
    }

    if (!userRecord) {
      return res.status(401).json({ error: 'Invalid user credentials' });
    }

    if (userRecord.status === 'suspended') {
      return res.status(403).json({ error: 'Your user account is suspended' });
    }

    const cached = getCachedLicense();
    if (cached && !cached.valid) {
      const st = (cached.status || 'revoked').toUpperCase();
      return res.status(403).json({
        error: `Organization license is currently ${st}. WhatsApp messaging portal is blocked. Please contact your Reseller Admin.`,
        license_status: cached.status
      });
    }

    const isValidPassword = await bcrypt.compare(password, userRecord.password_hash);
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid user credentials' });
    }

    const secret = process.env.JWT_SECRET || 'vendor_backend_jwt_secret_key_2026';
    const token = jwt.sign(
      {
        id: userRecord.id,
        admin_id: userRecord.admin_id,
        email: userRecord.email,
        name: userRecord.name,
        role: 'user'
      },
      secret,
      { expiresIn: '1d' }
    );

    return res.json({
      message: 'User login successful',
      token,
      user: {
        id: userRecord.id,
        name: userRecord.name,
        email: userRecord.email,
        must_reset_password: Boolean(userRecord.must_reset_password)
      }
    });
  } catch (error: any) {
    return res.status(500).json({ error: 'User login error' });
  }
}

export async function resetUserPassword(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const { new_password, password } = req.body;
    const targetPassword = new_password || password;
    if (!targetPassword || targetPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters' });
    }

    const newHash = await bcrypt.hash(targetPassword, 10);

    if (isFallback()) {
      const u = fallbackDb.users.find(usr => usr.id === user.id);
      if (u) {
        u.password_hash = newHash;
        u.must_reset_password = 0;
      }
    } else {
      const pool = await getDbPool();
      if (pool) {
        await pool.query('UPDATE users SET password_hash = ?, must_reset_password = 0 WHERE id = ?', [newHash, user.id]);
      }
    }

    return res.json({ message: 'Password reset successfully' });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to reset password' });
  }
}

export async function startSession(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const { mode } = req.body;
    const selectedMode = (mode || 'mode1').toLowerCase();

    // Refresh phone home status to get real-time global kill-switch updates
    await performPhoneHomeCheck();

    if (!isModeAllowed(selectedMode)) {
      return res.status(403).json({
        error: `Mode '${selectedMode}' is either disabled globally or not permitted on your reseller's license`
      });
    }

    const provider = ModeRegistry.get(selectedMode);
    const targetSessionId = `usr_${user.id}_${selectedMode}`;

    let liveStatus: 'qr_pending' | 'connected' | 'disconnected' | 'failed' = 'disconnected';
    try {
      liveStatus = await provider.getStatus(targetSessionId);
    } catch (e) {}

    let qrCode: string | null = null;
    if (liveStatus !== 'connected') {
      const qrRes = await provider.startSession(targetSessionId);
      qrCode = qrRes.qrCode || null;
      if (qrCode) {
        liveStatus = 'qr_pending';
      } else {
        const finalStatus = await provider.getStatus(targetSessionId);
        liveStatus = finalStatus === 'connected' ? 'connected' : 'qr_pending';
      }
    }

    let sessionRecord: any = null;
    if (isFallback()) {
      sessionRecord = fallbackDb.sessions.find(s => s.user_id === user.id && s.mode === selectedMode);
      if (sessionRecord) {
        sessionRecord.status = liveStatus;
        sessionRecord.qr_code = qrCode;
        sessionRecord.provider_session_id = targetSessionId;
        sessionRecord.last_active_at = new Date().toISOString();
      } else {
        sessionRecord = {
          id: fallbackDb.sessions.length + 1,
          user_id: user.id,
          mode: selectedMode,
          provider_session_id: targetSessionId,
          phone_number: '+1234567890',
          status: liveStatus,
          qr_code: qrCode,
          connected_at: liveStatus === 'connected' ? new Date().toISOString() : null,
          last_active_at: new Date().toISOString(),
          failure_count: 0,
          created_at: new Date().toISOString()
        };
        fallbackDb.sessions.push(sessionRecord);
      }
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [existing]: any = await pool.query(
          'SELECT * FROM sessions WHERE user_id = ? AND mode = ? ORDER BY id DESC LIMIT 1',
          [user.id, selectedMode]
        );
        if (existing.length > 0) {
          sessionRecord = existing[0];
          await pool.query(
            'UPDATE sessions SET status = ?, qr_code = ?, provider_session_id = ?, last_active_at = ? WHERE id = ?',
            [liveStatus, qrCode, targetSessionId, new Date(), sessionRecord.id]
          );
          sessionRecord.status = liveStatus;
          sessionRecord.qr_code = qrCode;
        } else {
          const [result]: any = await pool.query(
            `INSERT INTO sessions (user_id, mode, provider_session_id, phone_number, status, qr_code, last_active_at)
             VALUES (?, ?, ?, '+1234567890', ?, ?, ?)`,
            [user.id, selectedMode, targetSessionId, liveStatus, qrCode, new Date()]
          );
          sessionRecord = {
            id: result.insertId,
            user_id: user.id,
            mode: selectedMode,
            provider_session_id: targetSessionId,
            status: liveStatus,
            qr_code: qrCode
          };
        }
      }
    }

    return res.status(201).json({
      message: `Session initialized for ${selectedMode.toUpperCase()}`,
      session: {
        id: sessionRecord.id,
        user_id: user.id,
        mode: selectedMode,
        status: liveStatus,
        qr_code: qrCode
      }
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to start session' });
  }
}

export async function getSessionQr(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const requestedMode = (req.query.mode as string)?.toLowerCase();

    let targetSession: any = null;

    if (isFallback()) {
      if (requestedMode) {
        targetSession = fallbackDb.sessions.find(s => s.user_id === user.id && s.mode === requestedMode);
      } else {
        targetSession = fallbackDb.sessions.filter(s => s.user_id === user.id).slice(-1)[0] || null;
      }
    } else {
      const pool = await getDbPool();
      if (pool) {
        if (requestedMode) {
          const [rows]: any = await pool.query(
            'SELECT * FROM sessions WHERE user_id = ? AND mode = ? ORDER BY id DESC LIMIT 1',
            [user.id, requestedMode]
          );
          if (rows.length > 0) targetSession = rows[0];
        } else {
          const [rows]: any = await pool.query(
            'SELECT * FROM sessions WHERE user_id = ? ORDER BY id DESC LIMIT 1',
            [user.id]
          );
          if (rows.length > 0) targetSession = rows[0];
        }
      }
    }

    const sessionMode = requestedMode || (targetSession ? targetSession.mode : 'mode1');
    const targetSessionId = targetSession ? targetSession.provider_session_id : `usr_${user.id}_${sessionMode}`;

    let liveStatus: 'qr_pending' | 'connected' | 'disconnected' | 'failed' = targetSession?.status || 'disconnected';
    let currentQr: string | null = targetSession?.qr_code || null;

    try {
      const provider = ModeRegistry.get(sessionMode);
      const providerStatus = await provider.getStatus(targetSessionId);

      if (providerStatus === 'connected') {
        liveStatus = 'connected';
        currentQr = null;
      } else if (providerStatus === 'qr_pending' || targetSession?.status === 'qr_pending') {
        if (typeof (provider as any).fetchQr === 'function') {
          const qrRes = await (provider as any).fetchQr(targetSessionId);
          if (qrRes.status === 'connected') {
            liveStatus = 'connected';
            currentQr = null;
          } else if (qrRes.qrCode) {
            currentQr = qrRes.qrCode;
            liveStatus = 'qr_pending';
          } else {
            liveStatus = 'qr_pending';
            currentQr = null;
          }
        } else {
          const qrRes = await provider.startSession(targetSessionId);
          if (qrRes && qrRes.qrCode) {
            currentQr = qrRes.qrCode;
            liveStatus = 'qr_pending';
          } else {
            liveStatus = 'qr_pending';
            currentQr = null;
          }
        }
      } else {
        liveStatus = 'disconnected';
        currentQr = null;
      }

      if (targetSession && !isFallback()) {
        const pool = await getDbPool();
        if (pool) {
          await pool.query(
            'UPDATE sessions SET status = ?, qr_code = ?, last_active_at = ? WHERE id = ?',
            [liveStatus, currentQr, new Date(), targetSession.id]
          );
        }
      }
    } catch (e) {}

    return res.json({
      session: {
        id: targetSession?.id || 1,
        mode: sessionMode,
        status: liveStatus,
        qr_code: currentQr,
        phone_number: targetSession?.phone_number || '+1234567890',
        failure_count: targetSession?.failure_count || 0
      }
    });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to retrieve session QR' });
  }
}

export async function switchMode(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const { newMode } = req.body;
    const targetMode = (newMode || 'mode1').toLowerCase();

    // Refresh phone home status to get real-time global kill-switch updates
    await performPhoneHomeCheck();

    if (!isModeAllowed(targetMode)) {
      return res.status(403).json({
        error: `Mode '${targetMode}' is either disabled globally or not permitted on your reseller's license`
      });
    }

    const targetSessionId = `usr_${user.id}_${targetMode}`;

    // Look up existing session record for this user and mode
    let sessionRecord: any = null;
    if (isFallback()) {
      sessionRecord = fallbackDb.sessions.find(s => s.user_id === user.id && s.mode === targetMode) || null;
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [rows]: any = await pool.query(
          'SELECT * FROM sessions WHERE user_id = ? AND mode = ? ORDER BY id DESC LIMIT 1',
          [user.id, targetMode]
        );
        if (rows.length > 0) sessionRecord = rows[0];
      }
    }

    // Quick non-blocking live status check
    let liveStatus: 'qr_pending' | 'connected' | 'disconnected' | 'failed' = sessionRecord?.status || 'disconnected';
    let currentQr: string | null = sessionRecord?.qr_code || null;

    try {
      const provider = ModeRegistry.get(targetMode);
      const providerStatus = await provider.getStatus(targetSessionId);
      if (providerStatus === 'connected') {
        liveStatus = 'connected';
        currentQr = null;
      } else if (providerStatus === 'qr_pending') {
        liveStatus = 'qr_pending';
      } else {
        liveStatus = providerStatus;
      }
    } catch (e) {}

    if (isFallback()) {
      if (sessionRecord) {
        sessionRecord.status = liveStatus;
        sessionRecord.qr_code = currentQr;
        sessionRecord.last_active_at = new Date().toISOString();
      } else {
        sessionRecord = {
          id: fallbackDb.sessions.length + 1,
          user_id: user.id,
          mode: targetMode,
          provider_session_id: targetSessionId,
          phone_number: '+1234567890',
          status: liveStatus,
          qr_code: currentQr,
          connected_at: liveStatus === 'connected' ? new Date().toISOString() : null,
          last_active_at: new Date().toISOString(),
          failure_count: 0,
          created_at: new Date().toISOString()
        };
        fallbackDb.sessions.push(sessionRecord);
      }
    } else {
      const pool = await getDbPool();
      if (pool) {
        if (sessionRecord) {
          await pool.query(
            'UPDATE sessions SET status = ?, qr_code = ?, provider_session_id = ?, last_active_at = ? WHERE id = ?',
            [liveStatus, currentQr, targetSessionId, new Date(), sessionRecord.id]
          );
          sessionRecord.status = liveStatus;
          sessionRecord.qr_code = currentQr;
        } else {
          const [result]: any = await pool.query(
            `INSERT INTO sessions (user_id, mode, provider_session_id, phone_number, status, qr_code, last_active_at)
             VALUES (?, ?, ?, '+1234567890', ?, ?, ?)`,
            [user.id, targetMode, targetSessionId, liveStatus, currentQr, new Date()]
          );
          sessionRecord = {
            id: result.insertId,
            user_id: user.id,
            mode: targetMode,
            provider_session_id: targetSessionId,
            status: liveStatus,
            qr_code: currentQr
          };
        }
      }
    }

    return res.json({
      message: `Mode successfully switched to ${targetMode.toUpperCase()}`,
      session: {
        id: sessionRecord?.id || 1,
        mode: targetMode,
        status: liveStatus,
        qr_code: currentQr
      }
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to switch mode' });
  }
}

async function resolveUserSession(userId: number, requestedMode?: string) {
  let session: any = null;

  if (isFallback()) {
    if (requestedMode) {
      session = fallbackDb.sessions.find(s => s.user_id === userId && s.mode === requestedMode && s.status !== 'disconnected');
    } else {
      session = fallbackDb.sessions.find(s => s.user_id === userId && s.status === 'connected')
             || fallbackDb.sessions.filter(s => s.user_id === userId && s.status !== 'disconnected').slice(-1)[0];
    }
  } else {
    const pool = await getDbPool();
    if (pool) {
      if (requestedMode) {
        const [mRows]: any = await pool.query(
          "SELECT * FROM sessions WHERE user_id = ? AND mode = ? AND status != 'disconnected' ORDER BY id DESC LIMIT 1",
          [userId, requestedMode]
        );
        if (mRows.length > 0) session = mRows[0];
      } else {
        const [cRows]: any = await pool.query(
          "SELECT * FROM sessions WHERE user_id = ? AND status = 'connected' ORDER BY id DESC LIMIT 1",
          [userId]
        );
        if (cRows.length > 0) {
          session = cRows[0];
        } else {
          const [allRows]: any = await pool.query(
            "SELECT * FROM sessions WHERE user_id = ? AND status != 'disconnected' ORDER BY id DESC LIMIT 1",
            [userId]
          );
          if (allRows.length > 0) session = allRows[0];
        }
      }
    }
  }

  if (session) {
    try {
      const provider = ModeRegistry.get(session.mode);
      const liveStatus = await provider.getStatus(session.provider_session_id);
      if (liveStatus !== session.status) {
        session.status = liveStatus;
        if (!isFallback()) {
          const pool = await getDbPool();
          if (pool) {
            await pool.query('UPDATE sessions SET status = ? WHERE id = ?', [liveStatus, session.id]);
          }
        }
      }
    } catch (e) {}
  }

  return session;
}

export async function sendMessage(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const { to, message, mode } = req.body;
    if (!to || !message) {
      return res.status(400).json({ error: 'Recipient phone number (to) and message text are required' });
    }

    const session = await resolveUserSession(user.id, mode);
    const modeToUse = session ? session.mode : (mode || 'mode1');
    const sessionIdToUse = session ? session.id : 1;
    const providerSessionId = session ? session.provider_session_id : `usr_${user.id}_${modeToUse}`;

    if (modeToUse !== 'mode3' && (!session || session.status !== 'connected')) {
      return res.status(400).json({
        error: `WhatsApp is not connected for ${modeToUse.toUpperCase()}. Please scan the QR code in your dashboard first.`
      });
    }

    const result = await processBulkSendJob({
      userId: user.id,
      sessionId: sessionIdToUse,
      providerSessionId: providerSessionId,
      mode: modeToUse,
      items: [{ to, message }]
    });

    if (result.sent > 0) {
      return res.json({ message: 'Message sent successfully', to });
    } else {
      return res.status(400).json({ error: result.errors[0] || 'Failed to send message' });
    }
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to send message' });
  }
}

export async function sendBulkMessages(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const { list, mode, message_type = 'text', media_payload, media_filename, default_caption, delay_ms } = req.body;
    if (!Array.isArray(list) || list.length === 0) {
      return res.status(400).json({ error: 'List array of recipients is required' });
    }

    const session = await resolveUserSession(user.id, mode);
    const modeToUse = session ? session.mode : (mode || 'mode1');
    const sessionIdToUse = session ? session.id : 1;
    const providerSessionId = session ? session.provider_session_id : `usr_${user.id}_${modeToUse}`;

    if (modeToUse !== 'mode3' && (!session || session.status !== 'connected')) {
      return res.status(400).json({
        error: `WhatsApp is not connected for ${modeToUse.toUpperCase()}. Please scan the QR code in your dashboard first.`
      });
    }

    const summary = await processBulkSendJob({
      userId: user.id,
      sessionId: sessionIdToUse,
      providerSessionId: providerSessionId,
      mode: modeToUse,
      messageType: message_type,
      mediaPayload: media_payload,
      mediaFilename: media_filename,
      defaultCaption: default_caption,
      delayMs: Number(delay_ms) || 1500,
      items: list
    });

    return res.json({
      message: 'Bulk job processed',
      summary
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to process bulk send job' });
  }
}

// ─── UNIFIED MULTI-MEDIA BULK CAMPAIGN DISPATCHER ────────────────────────────
export async function dispatchCampaign(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const {
      campaign_name,
      message_type = 'text',
      target_source = 'direct', // 'group' | 'csv' | 'direct'
      group_id,
      recipients, // Array<{ to, name?, message?, caption? }>
      media_payload,
      media_filename,
      default_caption,
      delay_ms = 2000,
      mode
    } = req.body;

    let targetItems: Array<{ to: string; name?: string; message?: string; caption?: string; variables?: any }> = [];

    // 1. Resolve Recipient List
    if (target_source === 'group') {
      const gId = Number(group_id);
      if (!gId) return res.status(400).json({ error: 'Please select a valid contact group' });

      if (isFallback()) {
        const groupContacts = fallbackDb.contacts.filter(c => c.user_id === user.id && c.group_id === gId);
        targetItems = groupContacts.map(c => ({
          to: c.phone_number,
          name: c.name,
          caption: default_caption,
          message: default_caption
        }));
      } else {
        const pool = await getDbPool();
        if (pool) {
          const [rows]: any = await pool.query(
            'SELECT name, phone_number FROM contacts WHERE user_id = ? AND group_id = ?',
            [user.id, gId]
          );
          targetItems = rows.map((r: any) => ({
            to: r.phone_number,
            name: r.name,
            caption: default_caption,
            message: default_caption
          }));
        }
      }

      if (targetItems.length === 0) {
        return res.status(400).json({ error: 'The selected contact group has 0 contacts. Please add contacts first.' });
      }
    } else if (Array.isArray(recipients) && recipients.length > 0) {
      targetItems = recipients
        .map(r => ({
          to: String(r.to || r.phone || r.number || '').replace(/[^\d]/g, ''),
          name: r.name || '',
          message: r.message || default_caption,
          caption: r.caption || default_caption,
          variables: r.variables || null
        }))
        .filter(r => r.to.length >= 7);

      if (targetItems.length === 0) {
        return res.status(400).json({ error: 'No valid phone numbers found in recipient list' });
      }
    } else {
      return res.status(400).json({ error: 'Either a contact group or recipient list is required' });
    }

    // 0. Check User Account Expiry
    let userRecord: any = null;
    if (isFallback()) {
      userRecord = fallbackDb.users.find(u => u.id === user.id);
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [uRows]: any = await pool.query('SELECT * FROM users WHERE id = ?', [user.id]);
        if (uRows.length > 0) userRecord = uRows[0];
      }
    }

    if (userRecord?.expires_at && new Date(userRecord.expires_at).getTime() < Date.now()) {
      return res.status(403).json({
        error: `Your SMS plan expired on ${new Date(userRecord.expires_at).toLocaleDateString()}. Please contact your Reseller Administrator to recharge or extend your plan validity.`,
        is_expired: true
      });
    }

    // 2. Validate Active WhatsApp Session
    const session = await resolveUserSession(user.id, mode);
    const modeToUse = session ? session.mode : (mode || 'mode1');
    const sessionIdToUse = session ? session.id : 1;
    const providerSessionId = session ? session.provider_session_id : `usr_${user.id}_${modeToUse}`;

    if (modeToUse !== 'mode3' && (!session || session.status !== 'connected')) {
      return res.status(400).json({
        error: `WhatsApp is not connected for ${modeToUse.toUpperCase()}. Please scan the QR code in your dashboard first.`
      });
    }

    // 3. Launch Bulk Campaign Job
    const validatedDelay = Number(delay_ms) >= 0 ? Number(delay_ms) : (modeToUse === 'mode3' ? 200 : 5000);
    const summary = await processBulkSendJob({
      campaignName: campaign_name || `Campaign-${new Date().toISOString().slice(0, 16)}`,
      userId: user.id,
      sessionId: sessionIdToUse,
      providerSessionId: providerSessionId,
      mode: modeToUse,
      messageType: message_type,
      mediaPayload: media_payload,
      mediaFilename: media_filename,
      defaultCaption: default_caption,
      delayMs: validatedDelay,
      templateName: req.body.template_name,
      templateLanguage: req.body.template_language || 'en',
      templateComponents: req.body.template_components,
      templateVariableMapping: req.body.template_variable_mapping,
      isMarketingMessagesApi: Boolean(req.body.is_marketing_messages_api),
      messageActivitySharing: req.body.message_activity_sharing !== undefined ? Boolean(req.body.message_activity_sharing) : true,
      items: targetItems
    });

    return res.json({
      success: true,
      message: `Campaign completed: ${summary.sent} sent successfully, ${summary.failed} failed.`,
      summary
    });
  } catch (error: any) {
    console.error('dispatchCampaign error:', error);
    return res.status(500).json({ error: error.message || 'Failed to dispatch campaign' });
  }
}

// ─── GET CAMPAIGN HISTORY ───────────────────────────────────────────────────
export async function getCampaignHistory(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    let campaigns: any[] = [];
    if (isFallback()) {
      campaigns = fallbackDb.campaigns.filter(c => c.user_id === user.id).slice(-50).reverse();
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [rows]: any = await pool.query(
          'SELECT * FROM campaigns WHERE user_id = ? ORDER BY id DESC LIMIT 50',
          [user.id]
        );
        campaigns = rows;
      }
    }

    return res.json({ campaigns });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to fetch campaign history' });
  }
}

export async function getUserUsage(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const requestedMode = (req.query.mode as string)?.toLowerCase();

    let userRecord: any = null;
    let logs: any[] = [];
    let session: any = null;
    let allUserSessions: any[] = [];

    if (isFallback()) {
      userRecord = fallbackDb.users.find(u => u.id === user.id);
      logs = fallbackDb.messages_log.filter(m => m.user_id === user.id);
      allUserSessions = fallbackDb.sessions.filter(s => s.user_id === user.id);
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [uRows]: any = await pool.query('SELECT * FROM users WHERE id = ?', [user.id]);
        if (uRows.length > 0) userRecord = uRows[0];

        const [lRows]: any = await pool.query('SELECT * FROM messages_log WHERE user_id = ? ORDER BY id DESC LIMIT 50', [user.id]);
        logs = lRows;

        const [sRows]: any = await pool.query('SELECT * FROM sessions WHERE user_id = ?', [user.id]);
        allUserSessions = sRows;
      }
    }

    if (requestedMode) {
      session = allUserSessions.find(s => s.mode === requestedMode) || null;
    } else {
      session = allUserSessions.find(s => s.status === 'connected') || allUserSessions[allUserSessions.length - 1] || null;
    }

    const sessionMode = requestedMode || (session ? session.mode : 'mode1');
    const targetSessionId = session ? session.provider_session_id : `usr_${user.id}_${sessionMode}`;

    let liveStatus: 'qr_pending' | 'connected' | 'disconnected' | 'failed' = session?.status || 'disconnected';
    try {
      const provider = ModeRegistry.get(sessionMode);
      liveStatus = await provider.getStatus(targetSessionId);
      if (session && liveStatus !== session.status) {
        session.status = liveStatus;
        if (!isFallback()) {
          const pool = await getDbPool();
          if (pool) {
            await pool.query('UPDATE sessions SET status = ? WHERE id = ?', [liveStatus, session.id]);
          }
        }
      }
    } catch (e) {}

    const cached = getCachedLicense();

    const now = Date.now();
    let daysRemaining = 0;
    let isExpired = false;
    if (userRecord?.expires_at) {
      const diffMs = new Date(userRecord.expires_at).getTime() - now;
      daysRemaining = Math.max(0, Math.ceil(diffMs / (24 * 3600 * 1000)));
      isExpired = diffMs < 0;
    }

    return res.json({
      usage: {
        sms_quota_allocated: userRecord?.sms_quota_allocated || 0,
        sms_quota_used: userRecord?.sms_quota_used || 0,
        sms_quota_remaining: Math.max(0, (userRecord?.sms_quota_allocated || 0) - (userRecord?.sms_quota_used || 0)),
        validity_days: userRecord?.validity_days || 30,
        expires_at: userRecord?.expires_at || null,
        days_remaining: daysRemaining,
        is_expired: isExpired
      },
      current_session: {
        id: session?.id || 1,
        mode: sessionMode,
        status: liveStatus,
        failure_count: session?.failure_count || 0
      },
      allowed_modes: cached?.allowed_modes || ['mode1', 'mode2', 'mode3'],
      message_logs: logs
    });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to fetch user usage stats' });
  }
}

// ─── META OFFICIAL BUSINESS API CONTROLLERS ────────────────────────────────
export async function saveMetaBusinessConfig(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const { waba_id, phone_number_id, access_token, sender_number } = req.body;
    if (!phone_number_id || !access_token) {
      return res.status(400).json({ error: 'Phone Number ID and Permanent Access Token are required' });
    }

    const cleanPhoneId = String(phone_number_id).trim();
    const cleanToken = String(access_token).trim();
    const cleanWabaId = waba_id ? String(waba_id).trim() : null;
    const cleanSender = sender_number ? String(sender_number).trim() : null;

    // Test live validation against Meta Graph API
    let verifiedName = 'Official WhatsApp Business';
    let displayPhone = cleanSender || '';
    try {
      const metaRes = await axios.get(
        `https://graph.facebook.com/v20.0/${cleanPhoneId}`,
        {
          headers: { Authorization: `Bearer ${cleanToken}` },
          timeout: 10000
        }
      );
      if (metaRes.data?.id) {
        verifiedName = metaRes.data.verified_name || metaRes.data.display_phone_number || verifiedName;
        displayPhone = metaRes.data.display_phone_number || displayPhone;
      }
    } catch (metaErr: any) {
      const fbError = metaErr.response?.data?.error?.message || metaErr.message;
      return res.status(400).json({
        error: `Meta Verification Failed: ${fbError}. Please verify your Phone Number ID and Access Token in Meta Developer Console.`
      });
    }

    if (isFallback()) {
      let existing = fallbackDb.meta_business_configs.find(c => c.user_id === user.id);
      if (existing) {
        existing.waba_id = cleanWabaId;
        existing.phone_number_id = cleanPhoneId;
        existing.access_token = cleanToken;
        existing.sender_number = displayPhone;
        existing.verified_name = verifiedName;
        existing.status = 'connected';
        existing.updated_at = new Date().toISOString();
      } else {
        fallbackDb.meta_business_configs.push({
          id: fallbackDb.meta_business_configs.length + 1,
          user_id: user.id,
          waba_id: cleanWabaId,
          phone_number_id: cleanPhoneId,
          access_token: cleanToken,
          sender_number: displayPhone,
          verified_name: verifiedName,
          status: 'connected',
          created_at: new Date().toISOString()
        });
      }
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [existing]: any = await pool.query('SELECT id FROM meta_business_configs WHERE user_id = ?', [user.id]);
        if (existing.length > 0) {
          await pool.query(
            `UPDATE meta_business_configs 
             SET waba_id = ?, phone_number_id = ?, access_token = ?, sender_number = ?, verified_name = ?, status = 'connected', updated_at = NOW() 
             WHERE user_id = ?`,
            [cleanWabaId, cleanPhoneId, cleanToken, displayPhone, verifiedName, user.id]
          );
        } else {
          await pool.query(
            `INSERT INTO meta_business_configs (user_id, waba_id, phone_number_id, access_token, sender_number, verified_name, status) 
             VALUES (?, ?, ?, ?, ?, ?, 'connected')`,
            [user.id, cleanWabaId, cleanPhoneId, cleanToken, displayPhone, verifiedName]
          );
        }
      }
    }

    return res.json({
      success: true,
      message: 'Official WhatsApp Business Account successfully connected and verified!',
      config: {
        waba_id: cleanWabaId,
        phone_number_id: cleanPhoneId,
        sender_number: displayPhone,
        verified_name: verifiedName,
        status: 'connected'
      }
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to save Meta Business config' });
  }
}

export async function getMetaBusinessConfig(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    let config: any = null;
    if (isFallback()) {
      config = fallbackDb.meta_business_configs.find(c => c.user_id === user.id);
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [rows]: any = await pool.query('SELECT * FROM meta_business_configs WHERE user_id = ? ORDER BY id DESC LIMIT 1', [user.id]);
        if (rows.length > 0) config = rows[0];
      }
    }

    if (!config) {
      return res.json({ config: null });
    }

    const maskedToken = config.access_token && config.access_token.length > 12
      ? config.access_token.slice(0, 6) + '...' + config.access_token.slice(-4)
      : '••••••••';

    return res.json({
      config: {
        id: config.id,
        waba_id: config.waba_id,
        phone_number_id: config.phone_number_id,
        masked_token: maskedToken,
        sender_number: config.sender_number,
        verified_name: config.verified_name,
        status: config.status
      }
    });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to fetch Meta config' });
  }
}

export async function disconnectMetaBusinessConfig(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    if (isFallback()) {
      const config = fallbackDb.meta_business_configs.find(c => c.user_id === user.id);
      if (config) config.status = 'disconnected';
    } else {
      const pool = await getDbPool();
      if (pool) {
        await pool.query('UPDATE meta_business_configs SET status = ? WHERE user_id = ?', ['disconnected', user.id]);
      }
    }

    return res.json({ success: true, message: 'Official WhatsApp Business account disconnected successfully' });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to disconnect Meta config' });
  }
}

export async function getMode3Templates(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const mode3Provider = ModeRegistry.get('mode3') as any;
    if (!mode3Provider || !mode3Provider.getTemplates) {
      return res.status(400).json({ error: 'Mode 3 provider not available' });
    }

    const templates = await mode3Provider.getTemplates(user.id);
    return res.json({ templates });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to fetch Meta templates' });
  }
}

export async function getMode3Eligibility(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const mode3Provider = ModeRegistry.get('mode3') as any;
    if (!mode3Provider || !mode3Provider.getOnboardingStatus) {
      return res.status(400).json({ error: 'Mode 3 provider not available' });
    }

    const eligibility = await mode3Provider.getOnboardingStatus(user.id);
    return res.json(eligibility);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to fetch onboarding status' });
  }
}

export async function getUserQuotaHistory(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    let history: any[] = [];
    if (isFallback()) {
      history = fallbackDb.user_quota_history.filter(h => h.user_id === user.id);
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [rows]: any = await pool.query(
          'SELECT * FROM user_quota_history WHERE user_id = ? ORDER BY id DESC',
          [user.id]
        );
        history = rows;
      }
    }

    return res.json({ history });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to fetch user quota history' });
  }
}

export async function logoutSession(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const requestedMode = (req.body.mode as string)?.toLowerCase();

    let targetSession: any = null;
    if (isFallback()) {
      if (requestedMode) {
        targetSession = fallbackDb.sessions.find(s => s.user_id === user.id && s.mode === requestedMode);
      } else {
        targetSession = fallbackDb.sessions.filter(s => s.user_id === user.id).slice(-1)[0] || null;
      }
      if (targetSession) targetSession.status = 'disconnected';
    } else {
      const pool = await getDbPool();
      if (pool) {
        if (requestedMode) {
          const [rows]: any = await pool.query(
            'SELECT * FROM sessions WHERE user_id = ? AND mode = ? ORDER BY id DESC LIMIT 1',
            [user.id, requestedMode]
          );
          if (rows.length > 0) targetSession = rows[0];
          await pool.query('UPDATE sessions SET status = \'disconnected\', qr_code = NULL WHERE user_id = ? AND mode = ?', [user.id, requestedMode]);
        } else {
          const [rows]: any = await pool.query(
            'SELECT * FROM sessions WHERE user_id = ? ORDER BY id DESC LIMIT 1',
            [user.id]
          );
          if (rows.length > 0) targetSession = rows[0];
          await pool.query('UPDATE sessions SET status = \'disconnected\', qr_code = NULL WHERE user_id = ?', [user.id]);
        }
      }
    }

    const sessionMode = targetSession ? targetSession.mode : (requestedMode || 'mode1');
    const targetSessionId = targetSession ? targetSession.provider_session_id : `usr_${user.id}_${sessionMode}`;

    try {
      const provider = ModeRegistry.get(sessionMode);
      await provider.logoutSession(targetSessionId);
    } catch (e) {}

    return res.json({ message: `WhatsApp ${sessionMode.toUpperCase()} session logged out successfully` });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to logout session' });
  }
}

// Check Quota and Log Media Helpers
async function checkQuotaAndLogMedia(
  userId: number,
  sessionId: number,
  to: string,
  mode: string,
  type: 'image' | 'video' | 'document',
  caption?: string,
  filename?: string,
  mediaData?: string
) {
  const cachedLicense = getCachedLicense();
  let userQuotaOk = false;

  if (isFallback()) {
    const user = fallbackDb.users.find(u => u.id === userId);
    if (user && user.status === 'active' && user.sms_quota_used < user.sms_quota_allocated) {
      userQuotaOk = true;
    }
  } else {
    const pool = await getDbPool();
    if (pool) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [uRows]: any = await conn.query('SELECT status, sms_quota_allocated, sms_quota_used FROM users WHERE id = ? FOR UPDATE', [userId]);
        const user = uRows[0];

        if (user && user.status === 'active' && user.sms_quota_used < user.sms_quota_allocated) {
          userQuotaOk = true;
        }
        await conn.commit();
      } catch (e) {
        await conn.rollback();
      } finally {
        conn.release();
      }
    }
  }

  if (!userQuotaOk) {
    throw new Error('Allocated SMS quota limit reached. Please contact your administrator to recharge.');
  }
}

async function incrementUserQuotaInternal(userId: number) {
  if (isFallback()) {
    const u = fallbackDb.users.find(usr => usr.id === userId);
    if (u) u.sms_quota_used = (u.sms_quota_used || 0) + 1;
  } else {
    const pool = await getDbPool();
    if (pool) {
      await pool.query('UPDATE users SET sms_quota_used = sms_quota_used + 1 WHERE id = ?', [userId]);
    }
  }
}

async function logMediaMessage(sessionId: number, userId: number, toNumber: string, status: string, modeUsed: string, type: string, errorReason: string | null) {
  const record = {
    id: isFallback() ? fallbackDb.messages_log.length + 1 : undefined,
    session_id: sessionId,
    user_id: userId,
    to_number: toNumber,
    message_type: type,
    status,
    mode_used: modeUsed,
    error_reason: errorReason,
    sent_at: new Date().toISOString()
  };

  if (isFallback()) {
    fallbackDb.messages_log.push(record);
  } else {
    const pool = await getDbPool();
    if (pool) {
      await pool.query(
        `INSERT INTO messages_log (session_id, user_id, to_number, message_type, status, mode_used, error_reason)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [sessionId, userId, toNumber, type, status, modeUsed, errorReason]
      );
    }
  }
}

export async function sendPhoto(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const { to, base64, path, caption, mode } = req.body;
    const media = base64 || path;
    if (!to || !media) {
      return res.status(400).json({ error: 'Recipient phone number (to) and base64/path image are required' });
    }

    const session = await resolveUserSession(user.id, mode);
    const modeToUse = session ? session.mode : (mode || 'mode1');
    const sessionIdToUse = session ? session.id : 1;
    const providerSessionId = session ? session.provider_session_id : `usr_${user.id}_${modeToUse}`;

    if (modeToUse !== 'mode3' && (!session || session.status !== 'connected')) {
      return res.status(400).json({
        error: `WhatsApp is not connected for ${modeToUse.toUpperCase()}. Please scan the QR code in your dashboard first.`
      });
    }

    await checkQuotaAndLogMedia(user.id, sessionIdToUse, to, modeToUse, 'image', caption, undefined, media);

    const provider = ModeRegistry.get(modeToUse);
    const result = await provider.sendPhoto(providerSessionId, to, media, caption);

    if (result.success) {
      await incrementUserQuotaInternal(user.id);
      await logMediaMessage(sessionIdToUse, user.id, to, 'sent', modeToUse, 'image', null);
      performPhoneHomeCheck().catch(() => {});
      return res.json({ success: true, message: 'Photo sent successfully', to });
    } else {
      const errorMsg = result.error || 'Failed sending photo via provider';
      await logMediaMessage(sessionIdToUse, user.id, to, 'failed', modeToUse, 'image', errorMsg);
      return res.status(400).json({ error: errorMsg });
    }
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to send photo' });
  }
}

export async function sendVideo(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const { to, base64, path, caption, mode } = req.body;
    const media = base64 || path;
    if (!to || !media) {
      return res.status(400).json({ error: 'Recipient phone number (to) and base64/path video are required' });
    }

    const session = await resolveUserSession(user.id, mode);
    const modeToUse = session ? session.mode : (mode || 'mode1');
    const sessionIdToUse = session ? session.id : 1;
    const providerSessionId = session ? session.provider_session_id : `usr_${user.id}_${modeToUse}`;

    if (modeToUse !== 'mode3' && (!session || session.status !== 'connected')) {
      return res.status(400).json({
        error: `WhatsApp is not connected for ${modeToUse.toUpperCase()}. Please scan the QR code in your dashboard first.`
      });
    }

    await checkQuotaAndLogMedia(user.id, sessionIdToUse, to, modeToUse, 'video', caption, undefined, media);

    const provider = ModeRegistry.get(modeToUse);
    const result = await provider.sendVideo(providerSessionId, to, media, caption);

    if (result.success) {
      await incrementUserQuotaInternal(user.id);
      await logMediaMessage(sessionIdToUse, user.id, to, 'sent', modeToUse, 'video', null);
      performPhoneHomeCheck().catch(() => {});
      return res.json({ success: true, message: 'Video sent successfully', to });
    } else {
      const errorMsg = result.error || 'Failed sending video via provider';
      await logMediaMessage(sessionIdToUse, user.id, to, 'failed', modeToUse, 'video', errorMsg);
      return res.status(400).json({ error: errorMsg });
    }
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to send video' });
  }
}

export async function sendDocument(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const { to, base64, path, filename, caption, mode } = req.body;
    const media = base64 || path;
    if (!to || !media) {
      return res.status(400).json({ error: 'Recipient phone number (to) and base64/path document are required' });
    }

    const session = await resolveUserSession(user.id, mode);
    const modeToUse = session ? session.mode : (mode || 'mode1');
    const sessionIdToUse = session ? session.id : 1;
    const providerSessionId = session ? session.provider_session_id : `usr_${user.id}_${modeToUse}`;

    if (modeToUse !== 'mode3' && (!session || session.status !== 'connected')) {
      return res.status(400).json({
        error: `WhatsApp is not connected for ${modeToUse.toUpperCase()}. Please scan the QR code in your dashboard first.`
      });
    }

    await checkQuotaAndLogMedia(user.id, sessionIdToUse, to, modeToUse, 'document', caption, filename, media);

    const provider = ModeRegistry.get(modeToUse);
    const result = await provider.sendDocument(providerSessionId, to, media, filename, caption);

    if (result.success) {
      await incrementUserQuotaInternal(user.id);
      await logMediaMessage(sessionIdToUse, user.id, to, 'sent', modeToUse, 'document', null);
      performPhoneHomeCheck().catch(() => {});
      return res.json({ success: true, message: 'Document sent successfully', to });
    } else {
      const errorMsg = result.error || 'Failed sending document via provider';
      await logMediaMessage(sessionIdToUse, user.id, to, 'failed', modeToUse, 'document', errorMsg);
      return res.status(400).json({ error: errorMsg });
    }
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to send document' });
  }
}
