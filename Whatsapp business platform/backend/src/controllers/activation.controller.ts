import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { getDbPool, isFallback, memoryDb } from '../db/connection';
import {
  performPhoneHomeCheck,
  getActiveLicense,
  isLicenseOperational
} from '../services/phoneHome.service';

/**
 * Public Endpoint: Get System Activation & License Status
 */
export async function getActivationStatus(req: Request, res: Response) {
  try {
    const shouldSync = req.query.sync === 'true';
    let license = getActiveLicense();

    if (shouldSync || !license) {
      license = await performPhoneHomeCheck();
    }

    const hasLicense = Boolean(process.env.LICENSE_ID && process.env.LICENSE_KEY);
    const valid = Boolean(license && license.valid);
    const status = license?.status || (hasLicense ? 'unverified' : 'unactivated');

    const isGrace = Boolean(license?.grace_period_active);
    let message = 'License active and operational';

    if (isGrace) {
      message = `Offline Grace Period Active: Super Admin unreachable. ${license?.grace_hours_remaining || 0} hours remaining before operations lock.`;
    } else if (!valid) {
      message = status === 'grace_expired'
        ? '5-day offline grace period has expired without contacting Super Admin server. Messaging locked.'
        : `License is currently ${status}`;
    }

    const isGraceExpired = status === 'grace_expired';
    const isRevoked = status === 'revoked';
    const isExpired = status === 'expired';
    const operational = hasLicense && !isGraceExpired && !isRevoked && !isExpired;

    return res.json({
      activated: operational || valid,
      valid,
      has_license: hasLicense,
      license_id: license?.license_id || process.env.LICENSE_ID || null,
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
 * Public Endpoint: Activate System with Super Admin License Key
 */
export async function activateSystem(req: Request, res: Response) {
  try {
    const { license_id, license_key, password } = req.body;

    if (!license_id || !license_key) {
      return res.status(400).json({ error: 'License ID and License Key are required for system activation' });
    }

    if (!password || password.trim().length < 6) {
      return res.status(400).json({ error: 'Please choose an administrator password of at least 6 characters.' });
    }

    const userPassword = password.trim();

    // 1. Verify license by pinging Super Admin Central Server
    const licenseInfo = await performPhoneHomeCheck(license_id.trim(), license_key.trim());

    if (!licenseInfo || !licenseInfo.valid) {
      const reason = licenseInfo?.status === 'revoked'
        ? 'License has been revoked by Super Admin'
        : licenseInfo?.status === 'expired'
        ? 'License has expired'
        : 'Invalid license key or signature mismatch';
      return res.status(400).json({ error: `Activation failed: ${reason}` });
    }

    // 2. Set active license details in runtime memory (persisted permanently in DB system_license_cache)
    process.env.LICENSE_ID = license_id.trim();
    process.env.LICENSE_KEY = license_key.trim();

    // 3. Create or update the primary User account in local DB
    const userEmail = licenseInfo.admin_email;
    const userName = licenseInfo.admin_name || 'Administrator';

    if (!userEmail) {
      return res.status(400).json({ error: 'License verification error: Administrator email is missing in the Super Admin license.' });
    }

    const password_hash = await bcrypt.hash(userPassword, 10);

    let activeUser: any = null;

    if (isFallback()) {
      let existing = memoryDb.users.find(u => u.email === userEmail);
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
        const [rows]: any = await pool.query('SELECT * FROM users WHERE email = ?', [userEmail]);
        if (rows.length === 0) {
          const [result]: any = await pool.query(
            'INSERT INTO users (name, email, password_hash, status) VALUES (?, ?, ?, ?)',
            [userName, userEmail, password_hash, 'active']
          );
          activeUser = { id: result.insertId, name: userName, email: userEmail };
        } else {
          await pool.query(
            'UPDATE users SET name = ?, password_hash = ?, status = ? WHERE email = ?',
            [userName, password_hash, 'active', userEmail]
          );
          activeUser = { ...rows[0], name: userName };
        }
      }
    }

    // 4. Issue User JWT Token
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
      message: 'System activated successfully with Super Admin license!',
      token,
      user: {
        id: activeUser.id,
        name: activeUser.name,
        email: activeUser.email
      },
      license: {
        license_id,
        sms_quota_total: licenseInfo.sms_quota_total,
        sms_quota_used: licenseInfo.sms_quota_used,
        expires_at: licenseInfo.expires_at,
        status: licenseInfo.status
      }
    });
  } catch (error: any) {
    console.error('Activation error:', error);
    return res.status(500).json({ error: error.message || 'System activation failed' });
  }
}

/**
 * Public Endpoint: Force Synchronize with Super Admin
 */
export async function forceSyncLicense(req: Request, res: Response) {
  try {
    const result = await performPhoneHomeCheck();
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

