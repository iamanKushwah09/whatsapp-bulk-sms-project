import { Response } from 'express';
import bcrypt from 'bcryptjs';
import { getDbPool, isFallback, fallbackDb } from '../db/connection';
import { VendorAuthenticatedRequest } from '../middleware/rbac.middleware';
import { generateAndSendOtp, verifyOtpAndResetPassword } from '../services/otp.service';

// ─── Authenticated Change Password (Requires old_password) ──────────────────
export async function changePassword(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const admin = req.admin;
    const user = req.user;

    if (!admin && !user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { old_password, new_password } = req.body;

    if (!old_password || !new_password) {
      return res.status(400).json({ error: 'Current password and new password are required' });
    }

    if (new_password.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters long' });
    }

    if (!/[A-Z]/.test(new_password) || !/[0-9]/.test(new_password)) {
      return res.status(400).json({ error: 'New password must contain at least one uppercase letter and one number' });
    }

    if (old_password === new_password) {
      return res.status(400).json({ error: 'New password must be different from your current password' });
    }

    // 1. Reseller Admin Change Password
    if (admin) {
      let adminRecord: any = null;
      if (isFallback()) {
        adminRecord = fallbackDb.admins.find(a => a.id === admin.id);
      } else {
        const pool = await getDbPool();
        if (pool) {
          const [rows]: any = await pool.query('SELECT * FROM admins WHERE id = ?', [admin.id]);
          if (rows.length > 0) adminRecord = rows[0];
        }
      }

      if (!adminRecord) {
        return res.status(404).json({ error: 'Admin account not found' });
      }

      const isOldMatch = await bcrypt.compare(old_password, adminRecord.password_hash);
      if (!isOldMatch) {
        return res.status(400).json({ error: 'Incorrect current password' });
      }

      const newHash = await bcrypt.hash(new_password, 10);
      if (isFallback()) {
        adminRecord.password_hash = newHash;
      } else {
        const pool = await getDbPool();
        if (pool) {
          await pool.query('UPDATE admins SET password_hash = ? WHERE id = ?', [newHash, admin.id]);
        }
      }

      return res.json({ message: 'Admin password updated successfully' });
    }

    // 2. Client User Change Password
    if (user) {
      let userRecord: any = null;
      if (isFallback()) {
        userRecord = fallbackDb.users.find(u => u.id === user.id);
      } else {
        const pool = await getDbPool();
        if (pool) {
          const [rows]: any = await pool.query('SELECT * FROM users WHERE id = ?', [user.id]);
          if (rows.length > 0) userRecord = rows[0];
        }
      }

      if (!userRecord) {
        return res.status(404).json({ error: 'User account not found' });
      }

      const isOldMatch = await bcrypt.compare(old_password, userRecord.password_hash);
      if (!isOldMatch) {
        return res.status(400).json({ error: 'Incorrect current password' });
      }

      const newHash = await bcrypt.hash(new_password, 10);
      if (isFallback()) {
        userRecord.password_hash = newHash;
        userRecord.must_reset_password = 0;
      } else {
        const pool = await getDbPool();
        if (pool) {
          await pool.query('UPDATE users SET password_hash = ?, must_reset_password = 0 WHERE id = ?', [newHash, user.id]);
        }
      }

      return res.json({ message: 'User password updated successfully' });
    }

    return res.status(400).json({ error: 'Unable to process request' });
  } catch (error: any) {
    console.error('Change password error:', error);
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
  }
}

// ─── Public Forgot Password: Send OTP to Email ─────────────────────────────
export async function sendPasswordResetOtp(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const { email, user_type } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'Email address is required' });
    }

    const cleanEmail = String(email).trim().toLowerCase();

    // Basic email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }

    let determinedType: 'admin' | 'user' = user_type === 'admin' ? 'admin' : 'user';

    // Auto-detect account type if not specified
    if (!user_type || user_type === 'auto') {
      let foundInAdmin = false;
      if (isFallback()) {
        foundInAdmin = fallbackDb.admins.some(a => a.email.toLowerCase() === cleanEmail);
      } else {
        const pool = await getDbPool();
        if (pool) {
          const [aRows]: any = await pool.query('SELECT id FROM admins WHERE LOWER(email) = ?', [cleanEmail]);
          if (aRows.length > 0) foundInAdmin = true;
        }
      }
      determinedType = foundInAdmin ? 'admin' : 'user';
    }

    // Verify account exists
    let accountExists = false;
    if (determinedType === 'admin') {
      if (isFallback()) {
        accountExists = fallbackDb.admins.some(a => a.email.toLowerCase() === cleanEmail);
      } else {
        const pool = await getDbPool();
        if (pool) {
          const [rows]: any = await pool.query('SELECT id FROM admins WHERE LOWER(email) = ?', [cleanEmail]);
          if (rows.length > 0) accountExists = true;
        }
      }
    } else {
      if (isFallback()) {
        accountExists = fallbackDb.users.some(u => u.email.toLowerCase() === cleanEmail);
      } else {
        const pool = await getDbPool();
        if (pool) {
          const [rows]: any = await pool.query('SELECT id FROM users WHERE LOWER(email) = ?', [cleanEmail]);
          if (rows.length > 0) accountExists = true;
        }
      }
    }

    // SECURITY: Generic message to prevent email enumeration attacks
    // In production, always return the same success message regardless of whether account exists
    if (!accountExists) {
      // Log for admin auditing, but don't reveal to client
      console.warn(`[OTP] Password reset requested for non-existent ${determinedType} email: ${cleanEmail}`);
      return res.json({
        success: true,
        message: `If an account with this email exists, a 6-digit OTP has been sent. Please check your inbox and spam folder.`
      });
    }

    const result = await generateAndSendOtp(cleanEmail, determinedType);

    // Return ONLY success/message — NEVER return OTP, user_type detection, or internal state
    return res.json({
      success: result.success,
      message: `If an account with this email exists, a 6-digit OTP has been sent. Please check your inbox and spam folder.`
    });
  } catch (error: any) {
    console.error('Send OTP error:', error);
    // Don't leak specific error details about rate limits, etc. for security
    const userMessage = error.message?.includes('Too many OTP requests')
      ? error.message
      : 'Failed to process request. Please try again later.';
    return res.status(429).json({ error: userMessage });
  }
}

// ─── Public Forgot Password: Verify OTP & Reset Password ───────────────────
export async function verifyOtpAndReset(req: VendorAuthenticatedRequest, res: Response) {
  try {
    const { email, otp, new_password, user_type } = req.body;

    if (!email || !otp || !new_password) {
      return res.status(400).json({ error: 'Email, OTP, and new password are required' });
    }

    const targetType: 'admin' | 'user' = user_type === 'admin' ? 'admin' : 'user';
    const result = await verifyOtpAndResetPassword(email, otp, new_password, targetType);

    return res.json(result);
  } catch (error: any) {
    console.error('Verify OTP error:', error);
    return res.status(400).json({ error: error.message || 'Failed to verify OTP' });
  }
}
