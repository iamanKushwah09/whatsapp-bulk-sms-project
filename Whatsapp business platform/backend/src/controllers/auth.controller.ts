import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { getDbPool, isFallback, memoryDb } from '../db/connection';
import { getActiveLicense, loadUserLicenseFromDb } from '../services/phoneHome.service';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { generateAndSendOtp, verifyOtpAndResetPassword } from '../services/otp.service';

/**
 * Public Endpoint: User Login
 */
export async function login(req: Request, res: Response) {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    let user: any = null;

    if (isFallback()) {
      user = memoryDb.users.find(u => u.email.toLowerCase() === cleanEmail);
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [rows]: any = await pool.query('SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1', [cleanEmail]);
        if (rows.length > 0) user = rows[0];
      }
    }

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    if (user.status !== 'active') {
      return res.status(403).json({ error: 'User account is inactive. Please contact Super Admin.' });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const secret = process.env.JWT_SECRET || 'wa_cloud_standalone_super_secure_jwt_key_2026';
    const token = jwt.sign(
      {
        id: user.id,
        email: user.email,
        name: user.name
      },
      secret,
      { expiresIn: '365d' }
    );

    await loadUserLicenseFromDb(user.id);
    const license = getActiveLicense(user.id);

    return res.json({
      message: 'Logged in successfully',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email
      },
      license: license ? {
        license_id: license.license_id,
        status: license.status,
        sms_quota_total: license.sms_quota_total,
        sms_quota_used: license.sms_quota_used,
        sms_quota_remaining: Math.max(0, license.sms_quota_total - license.sms_quota_used),
        expires_at: license.expires_at,
        grace_period_active: license.grace_period_active,
        grace_hours_remaining: license.grace_hours_remaining
      } : null
    });
  } catch (error: any) {
    console.error('Login error:', error);
    return res.status(500).json({ error: error.message || 'Login failed' });
  }
}

/**
 * Public Endpoint: Request Password Reset OTP via Email
 */
export async function sendPasswordResetOtp(req: Request, res: Response) {
  try {
    const { email } = req.body;
    if (!email || !String(email).trim()) {
      return res.status(400).json({ error: 'Please enter your registered email address.' });
    }

    const result = await generateAndSendOtp(String(email).trim());
    return res.json(result);
  } catch (error: any) {
    console.error('sendPasswordResetOtp error:', error);
    return res.status(400).json({ error: error.message || 'Failed to send OTP.' });
  }
}

/**
 * Public Endpoint: Verify OTP & Set New Password
 */
export async function verifyOtpAndReset(req: Request, res: Response) {
  try {
    const { email, otp, new_password } = req.body;
    if (!email || !otp || !new_password) {
      return res.status(400).json({ error: 'Email, OTP, and new password are required.' });
    }

    const result = await verifyOtpAndResetPassword(String(email).trim(), String(otp).trim(), String(new_password).trim());
    return res.json(result);
  } catch (error: any) {
    console.error('verifyOtpAndReset error:', error);
    return res.status(400).json({ error: error.message || 'Failed to reset password.' });
  }
}

/**
 * Protected Endpoint: Change Password (Inside Dashboard, requires old_password)
 */
export async function changePassword(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const { old_password, new_password } = req.body;
    if (!old_password || !new_password) {
      return res.status(400).json({ error: 'Current password and new password are required.' });
    }

    if (String(new_password).trim().length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
    }

    if (old_password === new_password) {
      return res.status(400).json({ error: 'New password must be different from current password.' });
    }

    const pool = await getDbPool();
    if (isFallback()) {
      const dbUser = memoryDb.users.find(u => u.id === user.id);
      if (!dbUser) return res.status(404).json({ error: 'User not found.' });

      const isOldValid = await bcrypt.compare(old_password, dbUser.password_hash);
      if (!isOldValid) {
        return res.status(400).json({ error: 'Current password is incorrect.' });
      }

      dbUser.password_hash = await bcrypt.hash(new_password, 10);
      return res.json({ success: true, message: 'Password changed successfully!' });
    }

    if (!pool) return res.status(500).json({ error: 'Database unavailable' });

    const [rows]: any = await pool.query('SELECT password_hash FROM users WHERE id = ?', [user.id]);
    if (!rows || rows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const isOldValid = await bcrypt.compare(old_password, rows[0].password_hash);
    if (!isOldValid) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }

    const newHash = await bcrypt.hash(new_password, 10);
    await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, user.id]);

    return res.json({ success: true, message: 'Password updated successfully!' });
  } catch (error: any) {
    console.error('changePassword error:', error);
    return res.status(500).json({ error: error.message || 'Failed to change password.' });
  }
}

/**
 * Protected Endpoint: User Profile
 */
export async function getProfile(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    await loadUserLicenseFromDb(user.id);
    const license = getActiveLicense(user.id);

    return res.json({
      user,
      license: license ? {
        license_id: license.license_id,
        status: license.status,
        sms_quota_total: license.sms_quota_total,
        sms_quota_used: license.sms_quota_used,
        sms_quota_remaining: Math.max(0, license.sms_quota_total - license.sms_quota_used),
        expires_at: license.expires_at,
        grace_period_active: license.grace_period_active,
        grace_hours_remaining: license.grace_hours_remaining
      } : null
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to fetch profile' });
  }
}
