import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { getDbPool, isFallback, memoryDb } from '../db/connection';
import {
  performPhoneHomeCheck,
  getActiveLicense,
  loadUserLicenseFromDb,
  saveUserLicense
} from '../services/phoneHome.service';

/**
 * Extract optional userId from Authorization Bearer token for public endpoints.
 */
function getOptionalUserId(req: Request): number | undefined {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return undefined;
    const token = authHeader.split(' ')[1];
    const secret = process.env.JWT_SECRET || 'wa_cloud_standalone_super_secure_jwt_key_2026';
    const decoded = jwt.verify(token, secret) as any;
    return decoded?.id ? Number(decoded.id) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Public Endpoint: Get System Activation & Per-User License Status
 */
export async function getActivationStatus(req: Request, res: Response) {
  try {
    const shouldSync = req.query.sync === 'true';
    const userId = getOptionalUserId(req);

    if (userId) {
      await loadUserLicenseFromDb(userId);
    }

    let license = getActiveLicense(userId);
    if (shouldSync && (userId || process.env.LICENSE_ID)) {
      license = await performPhoneHomeCheck(undefined, undefined, userId);
    }

    // If unauthenticated (on Login screen), check if any user exists so LoginView is accessible
    let anyUserExists = false;
    if (!userId) {
      if (isFallback()) {
        anyUserExists = memoryDb.users.length > 0;
      } else {
        const pool = await getDbPool();
        if (pool) {
          const [uRows]: any = await pool.query('SELECT COUNT(*) as cnt FROM users');
          anyUserExists = Number(uRows?.[0]?.cnt || 0) > 0;
        }
      }
    }

    const hasLicense = Boolean(license?.license_id || (!userId && anyUserExists));
    const valid = Boolean(license && license.valid);
    const status = license?.status || (anyUserExists ? 'active' : 'unactivated');

    const isGrace = Boolean(license?.grace_period_active);
    let message = 'License active and operational';

    if (isGrace) {
      message = `Offline Grace Period Active: Super Admin unreachable. ${license?.grace_hours_remaining || 0} hours remaining before operations lock.`;
    } else if (license && !valid) {
      message = status === 'grace_expired'
        ? '5-day offline grace period has expired without contacting Super Admin server. Messaging locked.'
        : `License is currently ${status}`;
    }

    const isGraceExpired = status === 'grace_expired';
    const isRevoked = status === 'revoked';
    const isExpired = status === 'expired';
    const operational = hasLicense && !isGraceExpired && !isRevoked && !isExpired;

    return res.json({
      activated: operational || valid || anyUserExists,
      valid,
      has_license: hasLicense,
      license_id: license?.license_id || null,
      admin_email: license?.admin_email || null,
      admin_name: license?.admin_name || null,
      status,
      sms_quota_total: license?.sms_quota_total || 0,
      sms_quota_used: license?.sms_quota_used || 0,
      sms_quota_remaining: Math.max(0, (license?.sms_quota_total || 0) - (license?.sms_quota_used || 0)),
      expires_at: license?.expires_at || null,
      last_synced_at: license?.last_synced_at || null,
      last_successful_sync_at: license?.last_successful_sync_at || null,
      grace_period_active: isGrace,
      grace_hours_remaining: license?.grace_hours_remaining || 0,
      message
    });
  } catch (error: any) {
    return res.json({ activated: false, valid: false, error: error.message });
  }
}

/**
 * Public Endpoint: Activate a Client Account with their own Super Admin License Key
 */
export async function activateSystem(req: Request, res: Response) {
  try {
    const { license_id, license_key, password } = req.body;

    if (!license_id || !license_key) {
      return res.status(400).json({ error: 'License ID and License Key are required for activation' });
    }

    if (!password || password.trim().length < 6) {
      return res.status(400).json({ error: 'Please choose a password of at least 6 characters.' });
    }

    const userPassword = password.trim();

    // 1. Verify this specific client license with Super Admin Central Server
    const licenseInfo = await performPhoneHomeCheck(license_id.trim(), license_key.trim());

    if (!licenseInfo || !licenseInfo.valid) {
      const reason = licenseInfo?.status === 'revoked'
        ? 'License has been revoked by Super Admin'
        : licenseInfo?.status === 'expired'
        ? 'License has expired'
        : 'Invalid license key or signature mismatch';
      return res.status(400).json({ error: `Activation failed: ${reason}` });
    }

    const userEmail = String(licenseInfo.admin_email || '').trim().toLowerCase();
    const userName = licenseInfo.admin_name || 'Administrator';

    if (!userEmail) {
      return res.status(400).json({ error: 'License verification error: Email is missing in the Super Admin license.' });
    }

    const password_hash = await bcrypt.hash(userPassword, 10);
    let activeUser: any = null;

    if (isFallback()) {
      let existing = memoryDb.users.find((u) => u.email.toLowerCase() === userEmail);
      if (!existing) {
        existing = {
          id: memoryDb.users.length + 1,
          name: userName,
          email: userEmail,
          password_hash,
          status: 'active',
          created_at: new Date().toISOString()
        };
        memoryDb.users.push(existing);
      } else {
        existing.password_hash = password_hash;
        existing.name = userName;
      }
      activeUser = existing;
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [rows]: any = await pool.query('SELECT * FROM users WHERE LOWER(email) = ?', [userEmail]);
        if (rows.length === 0) {
          const [result]: any = await pool.query(
            'INSERT INTO users (name, email, password_hash, status) VALUES (?, ?, ?, ?)',
            [userName, userEmail, password_hash, 'active']
          );
          activeUser = { id: result.insertId, name: userName, email: userEmail };
        } else {
          await pool.query(
            'UPDATE users SET name = ?, password_hash = ?, status = ? WHERE id = ?',
            [userName, password_hash, 'active', rows[0].id]
          );
          activeUser = { ...rows[0], name: userName, email: userEmail };
        }
      }
    }

    // 2. Persist license specifically for THIS user (isolated multi-tenant quota & expiry)
    await saveUserLicense(activeUser.id, licenseInfo, license_key.trim());

    // 3. Issue User JWT Token
    const secret = process.env.JWT_SECRET || 'wa_cloud_standalone_super_secure_jwt_key_2026';
    const token = jwt.sign(
      {
        id: activeUser.id,
        email: activeUser.email,
        name: activeUser.name
      },
      secret,
      { expiresIn: '365d' }
    );

    return res.json({
      message: 'Account activated successfully with your Super Admin license!',
      token,
      user: {
        id: activeUser.id,
        name: activeUser.name,
        email: activeUser.email
      },
      license: {
        license_id: licenseInfo.license_id,
        sms_quota_total: licenseInfo.sms_quota_total,
        sms_quota_used: licenseInfo.sms_quota_used,
        sms_quota_remaining: Math.max(0, licenseInfo.sms_quota_total - licenseInfo.sms_quota_used),
        expires_at: licenseInfo.expires_at,
        status: licenseInfo.status
      }
    });
  } catch (error: any) {
    console.error('Activation error:', error);
    return res.status(500).json({ error: error.message || 'Account activation failed' });
  }
}

/**
 * Force Synchronize logged-in user's license with Super Admin
 */
export async function forceSyncLicense(req: Request, res: Response) {
  try {
    const userId = getOptionalUserId(req);
    const result = await performPhoneHomeCheck(undefined, undefined, userId);
    return res.json({
      success: true,
      valid: Boolean(result?.valid),
      status: result?.status || 'revoked',
      license_id: result?.license_id || null,
      sms_quota_total: result?.sms_quota_total || 0,
      sms_quota_used: result?.sms_quota_used || 0,
      message: result?.valid ? 'License verified with Super Admin!' : `License is currently ${result?.status || 'revoked'}`
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message || 'Sync failed' });
  }
}
