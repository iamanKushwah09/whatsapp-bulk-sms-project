"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendOtpEmail = sendOtpEmail;
exports.generateAndSendOtp = generateAndSendOtp;
exports.verifyOtpAndResetPassword = verifyOtpAndResetPassword;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const nodemailer_1 = __importDefault(require("nodemailer"));
const connection_1 = require("../db/connection");
function toMySQLDateTime(date) {
    return date.toISOString().slice(0, 19).replace('T', ' ');
}
// ─── Rate Limiter: In-Memory Store for OTP Throttling ────────────────────────
const rateLimitStore = new Map();
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 3;
function checkRateLimit(email) {
    const now = Date.now();
    const key = email.toLowerCase();
    const entry = rateLimitStore.get(key);
    if (!entry || (now - entry.windowStart > RATE_LIMIT_WINDOW_MS)) {
        rateLimitStore.set(key, { count: 1, windowStart: now });
        return { allowed: true };
    }
    if (entry.count >= RATE_LIMIT_MAX_REQUESTS) {
        const retryAfterSecs = Math.ceil((entry.windowStart + RATE_LIMIT_WINDOW_MS - now) / 1000);
        return { allowed: false, retryAfterSecs };
    }
    entry.count += 1;
    return { allowed: true };
}
// ─── Nodemailer SMTP Transporter ─────────────────────────────────────────────
function createTransporter() {
    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT) || 587;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    if (host && user && pass) {
        return nodemailer_1.default.createTransport({
            host,
            port,
            secure: port === 465,
            auth: { user, pass }
        });
    }
    return null;
}
// ─── OTP Email Dispatch ──────────────────────────────────────────────────────
async function sendOtpEmail(email, otp) {
    const transporter = createTransporter();
    const fromAddress = process.env.SMTP_FROM || 'no-reply@whatsappbulk.com';
    const htmlContent = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 540px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 10px 30px rgba(0,0,0,0.05);">
      <div style="background: linear-gradient(135deg, #2563eb 0%, #3b82f6 100%); padding: 28px 24px; text-align: center; color: #ffffff;">
        <h1 style="margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -0.5px;">Super Admin Console</h1>
        <p style="margin: 6px 0 0 0; font-size: 13px; opacity: 0.9;">Password Reset Verification Code</p>
      </div>
      <div style="padding: 32px 24px;">
        <p style="color: #334155; font-size: 15px; margin: 0 0 16px 0;">Hello Super Admin,</p>
        <p style="color: #475569; font-size: 14px; line-height: 1.6; margin: 0 0 24px 0;">
          A password reset was requested for your <strong>Super Admin</strong> account (<code>${email}</code>).
        </p>
        <div style="background: #f8fafc; border: 2px dashed #2563eb; border-radius: 12px; padding: 20px; text-align: center; margin-bottom: 24px;">
          <span style="display: block; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 6px;">Your 6-Digit OTP</span>
          <span style="font-size: 36px; font-weight: 800; color: #2563eb; letter-spacing: 8px; font-family: monospace;">${otp}</span>
        </div>
        <p style="color: #64748b; font-size: 13px; line-height: 1.5; margin: 0 0 16px 0;">
          ⏱️ This OTP is valid for <strong>10 minutes</strong>. If you did not initiate this request, your account may be compromised — change your password immediately.
        </p>
        <p style="color: #94a3b8; font-size: 12px; line-height: 1.5; margin: 0;">
          ⚠️ Never share this code with anyone. Our team will never ask for your OTP.
        </p>
      </div>
      <div style="background: #f1f5f9; padding: 16px 24px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #e2e8f0;">
        &copy; 2026 WhatsApp Bulk Platform &bull; Super Admin Authority
      </div>
    </div>
  `;
    if (transporter) {
        try {
            await transporter.sendMail({
                from: `"WhatsApp Platform Admin" <${fromAddress}>`,
                to: email,
                subject: `Your Super Admin Password Reset Code`,
                html: htmlContent
            });
            console.log(`[Super Admin OTP] ✅ OTP dispatched via SMTP to ${email}`);
            return true;
        }
        catch (err) {
            console.error(`[Super Admin OTP] ❌ SMTP dispatch failed for ${email}:`, err.message);
            throw new Error('Failed to send OTP email. Please contact support or try again later.');
        }
    }
    if (process.env.NODE_ENV === 'production') {
        console.error('[Super Admin OTP] ❌ SMTP not configured in production.');
        throw new Error('Email service is unavailable. Please contact support.');
    }
    console.log(`\n======================================================`);
    console.log(`🔑 [DEV ONLY — SUPER ADMIN OTP — NOT SENT VIA EMAIL]`);
    console.log(`📧 Target Email: ${email}`);
    console.log(`🔢 6-Digit Verification OTP: [ ${otp} ]`);
    console.log(`⏱️  Validity: 10 Minutes`);
    console.log(`💡 To send via real email, configure SMTP_HOST/SMTP_USER/SMTP_PASS in .env`);
    console.log(`======================================================\n`);
    return true;
}
// ─── Generate & Send OTP ─────────────────────────────────────────────────────
async function generateAndSendOtp(email) {
    const cleanEmail = email.trim().toLowerCase();
    const rateCheck = checkRateLimit(cleanEmail);
    if (!rateCheck.allowed) {
        throw new Error(`Too many OTP requests. Please wait ${rateCheck.retryAfterSecs} seconds before requesting again.`);
    }
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpHash = await bcryptjs_1.default.hash(otp, 10);
    if ((0, connection_1.isFallback)()) {
        connection_1.fallbackDb.password_reset_otps.push({
            id: connection_1.fallbackDb.password_reset_otps.length + 1,
            email: cleanEmail,
            user_type: 'super_admin',
            otp_hash: otpHash,
            attempts: 0,
            expires_at_ms: Date.now() + 10 * 60 * 1000,
            is_used: false,
            created_at: new Date().toISOString()
        });
    }
    else {
        const pool = await (0, connection_1.getDbPool)();
        if (pool) {
            // Ensure table exists
            await pool.query(`
        CREATE TABLE IF NOT EXISTS password_reset_otps (
          id INT AUTO_INCREMENT PRIMARY KEY,
          email VARCHAR(255) NOT NULL,
          user_type VARCHAR(50) DEFAULT 'super_admin',
          otp_hash VARCHAR(255) NOT NULL,
          attempts INT DEFAULT 0,
          expires_at DATETIME NOT NULL,
          is_used TINYINT(1) DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_email_type (email, user_type)
        )
      `);
            await pool.query('UPDATE password_reset_otps SET is_used = 1 WHERE LOWER(email) = ? AND user_type = ? AND is_used = 0', [cleanEmail, 'super_admin']);
            await pool.query(`INSERT INTO password_reset_otps (email, user_type, otp_hash, attempts, expires_at, is_used, created_at)
         VALUES (?, 'super_admin', ?, 0, DATE_ADD(NOW(), INTERVAL 10 MINUTE), 0, NOW())`, [cleanEmail, otpHash]);
        }
    }
    await sendOtpEmail(cleanEmail, otp);
    return {
        success: true,
        message: `If an account with this email exists, a 6-digit OTP has been sent. Please check your inbox and spam folder.`
    };
}
// ─── Verify OTP & Reset Password ─────────────────────────────────────────────
async function verifyOtpAndResetPassword(email, otp, newPassword) {
    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = otp.trim();
    if (!cleanOtp || cleanOtp.length !== 6) {
        throw new Error('Please enter a valid 6-digit OTP code');
    }
    if (!newPassword || newPassword.length < 6) {
        throw new Error('New password must be at least 6 characters long');
    }
    if (!/[A-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
        throw new Error('Password must contain at least one uppercase letter and one number');
    }
    let activeOtpRecord = null;
    if ((0, connection_1.isFallback)()) {
        const otps = connection_1.fallbackDb.password_reset_otps || [];
        activeOtpRecord = otps
            .filter((r) => r.email === cleanEmail && r.user_type === 'super_admin' && !r.is_used)
            .slice(-1)[0];
        if (activeOtpRecord && Date.now() > (activeOtpRecord.expires_at_ms || Date.now() + 1000)) {
            activeOtpRecord.is_expired = true;
        }
    }
    else {
        const pool = await (0, connection_1.getDbPool)();
        if (pool) {
            const [rows] = await pool.query('SELECT *, (expires_at < NOW()) as is_expired FROM password_reset_otps WHERE LOWER(email) = ? AND user_type = ? AND is_used = 0 ORDER BY id DESC LIMIT 1', [cleanEmail, 'super_admin']);
            if (rows.length > 0)
                activeOtpRecord = rows[0];
        }
    }
    if (!activeOtpRecord) {
        throw new Error('No active OTP request found. Please request a new OTP.');
    }
    if (activeOtpRecord.is_expired || activeOtpRecord.is_expired === 1) {
        if (!(0, connection_1.isFallback)()) {
            const pool = await (0, connection_1.getDbPool)();
            if (pool)
                await pool.query('UPDATE password_reset_otps SET is_used = 1 WHERE id = ?', [activeOtpRecord.id]);
        }
        else {
            activeOtpRecord.is_used = true;
        }
        throw new Error('OTP has expired. Please request a new OTP.');
    }
    if (activeOtpRecord.attempts >= 5) {
        if (!(0, connection_1.isFallback)()) {
            const pool = await (0, connection_1.getDbPool)();
            if (pool)
                await pool.query('UPDATE password_reset_otps SET is_used = 1 WHERE id = ?', [activeOtpRecord.id]);
        }
        else {
            activeOtpRecord.is_used = true;
        }
        throw new Error('Maximum verification attempts exceeded. Please request a new OTP.');
    }
    const isMatch = await bcryptjs_1.default.compare(cleanOtp, activeOtpRecord.otp_hash);
    if (!isMatch) {
        if ((0, connection_1.isFallback)()) {
            activeOtpRecord.attempts = (activeOtpRecord.attempts || 0) + 1;
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool)
                await pool.query('UPDATE password_reset_otps SET attempts = attempts + 1 WHERE id = ?', [activeOtpRecord.id]);
        }
        const remaining = 4 - (activeOtpRecord.attempts || 0);
        throw new Error(`Invalid OTP code. ${remaining > 0 ? `${remaining} attempt(s) remaining.` : 'Please request a new OTP.'}`);
    }
    // Reset password
    const newPasswordHash = await bcryptjs_1.default.hash(newPassword, 10);
    if ((0, connection_1.isFallback)()) {
        const admin = connection_1.fallbackDb.super_admins.find(a => a.email.toLowerCase() === cleanEmail);
        if (!admin)
            throw new Error('Super Admin account not found');
        admin.password_hash = newPasswordHash;
    }
    else {
        const pool = await (0, connection_1.getDbPool)();
        if (pool) {
            const [res] = await pool.query('UPDATE super_admins SET password_hash = ? WHERE LOWER(email) = ?', [newPasswordHash, cleanEmail]);
            if (res.affectedRows === 0)
                throw new Error('Super Admin account not found');
        }
    }
    // Mark OTP as used
    if ((0, connection_1.isFallback)()) {
        activeOtpRecord.is_used = true;
    }
    else {
        const pool = await (0, connection_1.getDbPool)();
        if (pool) {
            await pool.query('UPDATE password_reset_otps SET is_used = 1 WHERE LOWER(email) = ? AND user_type = ? AND is_used = 0', [cleanEmail, 'super_admin']);
        }
    }
    return {
        success: true,
        message: 'Password reset successfully! You can now log in with your new password.'
    };
}
