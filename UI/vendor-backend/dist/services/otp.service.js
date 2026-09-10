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
// Key: email, Value: { count, windowStart }
const rateLimitStore = new Map();
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15-minute sliding window
const RATE_LIMIT_MAX_REQUESTS = 3; // Max 3 OTP requests per window
function checkRateLimit(email) {
    const now = Date.now();
    const key = email.toLowerCase();
    const entry = rateLimitStore.get(key);
    if (!entry || (now - entry.windowStart > RATE_LIMIT_WINDOW_MS)) {
        // New window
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
async function sendOtpEmail(email, otp, userType) {
    const transporter = createTransporter();
    const fromAddress = process.env.SMTP_FROM || 'no-reply@whatsappbulk.com';
    const htmlContent = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 540px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 10px 30px rgba(0,0,0,0.05);">
      <div style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); padding: 28px 24px; text-align: center; color: #ffffff;">
        <h1 style="margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -0.5px;">WhatsApp Bulk Platform</h1>
        <p style="margin: 6px 0 0 0; font-size: 13px; opacity: 0.9;">Password Reset Verification Code</p>
      </div>
      <div style="padding: 32px 24px;">
        <p style="color: #334155; font-size: 15px; margin: 0 0 16px 0;">Hello,</p>
        <p style="color: #475569; font-size: 14px; line-height: 1.6; margin: 0 0 24px 0;">
          We received a request to reset the password for your <strong>${userType === 'admin' ? 'Reseller Admin' : 'Client User'}</strong> account (<code>${email}</code>).
        </p>
        <div style="background: #f8fafc; border: 2px dashed #10b981; border-radius: 12px; padding: 20px; text-align: center; margin-bottom: 24px;">
          <span style="display: block; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 6px;">Your 6-Digit OTP</span>
          <span style="font-size: 36px; font-weight: 800; color: #059669; letter-spacing: 8px; font-family: monospace;">${otp}</span>
        </div>
        <p style="color: #64748b; font-size: 13px; line-height: 1.5; margin: 0 0 16px 0;">
          ⏱️ This OTP is valid for <strong>10 minutes</strong>. If you did not initiate this request, please ignore this email or contact support.
        </p>
        <p style="color: #94a3b8; font-size: 12px; line-height: 1.5; margin: 0;">
          ⚠️ Never share this code with anyone. Our team will never ask for your OTP.
        </p>
      </div>
      <div style="background: #f1f5f9; padding: 16px 24px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #e2e8f0;">
        &copy; 2026 WhatsApp Bulk Platform &bull; Security & RBAC Engine
      </div>
    </div>
  `;
    if (transporter) {
        try {
            await transporter.sendMail({
                from: `"WhatsApp Bulk Platform" <${fromAddress}>`,
                to: email,
                subject: `Your Password Reset Code - WhatsApp Bulk Platform`,
                html: htmlContent
            });
            console.log(`[OTP Service] ✅ OTP dispatched via SMTP to ${email}`);
            return true;
        }
        catch (err) {
            console.error(`[OTP Service] ❌ SMTP dispatch failed for ${email}:`, err.message);
            // In production, throw so the user sees an error instead of silently swallowing
            throw new Error('Failed to send OTP email. Please contact support or try again later.');
        }
    }
    // ─── NO SMTP CONFIGURED ───────────────────────────────────────────
    // In production, this is a hard error — OTP must go via real email
    if (process.env.NODE_ENV === 'production') {
        console.error('[OTP Service] ❌ SMTP not configured in production. Cannot send OTP.');
        throw new Error('Email service is unavailable. Please contact support.');
    }
    // In dev/test only: log OTP to server console (NEVER to client)
    console.log(`\n======================================================`);
    console.log(`🔑 [DEV ONLY — OTP SERVICE — NOT SENT VIA EMAIL]`);
    console.log(`📧 Target Email: ${email} (${userType.toUpperCase()})`);
    console.log(`🔢 6-Digit Verification OTP: [ ${otp} ]`);
    console.log(`⏱️  Validity: 10 Minutes`);
    console.log(`💡 To send via real email, configure SMTP_HOST/SMTP_USER/SMTP_PASS in .env`);
    console.log(`======================================================\n`);
    return true;
}
// ─── Generate & Send OTP ─────────────────────────────────────────────────────
async function generateAndSendOtp(email, userType) {
    const cleanEmail = email.trim().toLowerCase();
    // 1. Rate limiting check
    const rateCheck = checkRateLimit(cleanEmail);
    if (!rateCheck.allowed) {
        throw new Error(`Too many OTP requests. Please wait ${rateCheck.retryAfterSecs} seconds before requesting again.`);
    }
    // 2. Generate secure 6-digit numeric OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpHash = await bcryptjs_1.default.hash(otp, 10);
    const expiresDate = new Date(Date.now() + 10 * 60 * 1000); // 10 mins
    const expiresAt = toMySQLDateTime(expiresDate);
    const createdAt = toMySQLDateTime(new Date());
    if ((0, connection_1.isFallback)()) {
        connection_1.fallbackDb.password_reset_otps.push({
            id: connection_1.fallbackDb.password_reset_otps.length + 1,
            email: cleanEmail,
            user_type: userType,
            otp_hash: otpHash,
            attempts: 0,
            expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
            expires_at_ms: Date.now() + 10 * 60 * 1000,
            is_used: false,
            created_at: new Date().toISOString()
        });
    }
    else {
        const pool = await (0, connection_1.getDbPool)();
        if (pool) {
            // Invalidate any prior active OTPs for this email/type
            await pool.query('UPDATE password_reset_otps SET is_used = 1 WHERE LOWER(email) = ? AND user_type = ? AND is_used = 0', [cleanEmail, userType]);
            // Insert new OTP record with 10 minute expiry using SQL NOW()
            await pool.query(`INSERT INTO password_reset_otps (email, user_type, otp_hash, attempts, expires_at, is_used, created_at)
         VALUES (?, ?, ?, 0, DATE_ADD(NOW(), INTERVAL 10 MINUTE), 0, NOW())`, [cleanEmail, userType, otpHash]);
        }
    }
    // 3. Dispatch OTP via email (throws on failure)
    await sendOtpEmail(cleanEmail, otp, userType);
    // 4. NEVER return the OTP to the client — production security
    return {
        success: true,
        message: `A 6-digit verification code has been sent to ${cleanEmail}. Please check your inbox (and spam folder). The code expires in 10 minutes.`
    };
}
// ─── Verify OTP & Reset Password ────────────────────────────────────────────
async function verifyOtpAndResetPassword(email, otp, newPassword, userType) {
    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = otp.trim();
    if (!cleanOtp || cleanOtp.length !== 6) {
        throw new Error('Please enter a valid 6-digit OTP code');
    }
    if (!newPassword || newPassword.length < 6) {
        throw new Error('New password must be at least 6 characters long');
    }
    // Basic password strength check
    if (!/[A-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
        throw new Error('Password must contain at least one uppercase letter and one number');
    }
    let activeOtpRecord = null;
    if ((0, connection_1.isFallback)()) {
        activeOtpRecord = connection_1.fallbackDb.password_reset_otps
            .filter(r => r.email === cleanEmail && r.user_type === userType && !r.is_used)
            .slice(-1)[0];
        if (activeOtpRecord && Date.now() > (activeOtpRecord.expires_at_ms || Date.now() + 1000)) {
            activeOtpRecord.is_expired = true;
        }
    }
    else {
        const pool = await (0, connection_1.getDbPool)();
        if (pool) {
            const [rows] = await pool.query('SELECT *, (expires_at < NOW()) as is_expired FROM password_reset_otps WHERE LOWER(email) = ? AND user_type = ? AND is_used = 0 ORDER BY id DESC LIMIT 1', [cleanEmail, userType]);
            if (rows.length > 0)
                activeOtpRecord = rows[0];
        }
    }
    if (!activeOtpRecord) {
        throw new Error('No active OTP request found for this email. Please request a new OTP.');
    }
    // Check expiration
    if (activeOtpRecord.is_expired || activeOtpRecord.is_expired === 1) {
        // Mark expired OTP as used to prevent reuse
        if (!(0, connection_1.isFallback)()) {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                await pool.query('UPDATE password_reset_otps SET is_used = 1 WHERE id = ?', [activeOtpRecord.id]);
            }
        }
        else {
            activeOtpRecord.is_used = true;
        }
        throw new Error('OTP has expired. Please request a new OTP.');
    }
    // Check attempt limit (max 5 wrong attempts)
    if (activeOtpRecord.attempts >= 5) {
        // Auto-invalidate after too many attempts
        if (!(0, connection_1.isFallback)()) {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                await pool.query('UPDATE password_reset_otps SET is_used = 1 WHERE id = ?', [activeOtpRecord.id]);
            }
        }
        else {
            activeOtpRecord.is_used = true;
        }
        throw new Error('Maximum verification attempts exceeded. This OTP has been invalidated. Please request a new OTP.');
    }
    // Verify OTP hash
    const isMatch = await bcryptjs_1.default.compare(cleanOtp, activeOtpRecord.otp_hash);
    if (!isMatch) {
        // Increment attempts
        if ((0, connection_1.isFallback)()) {
            activeOtpRecord.attempts = (activeOtpRecord.attempts || 0) + 1;
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                await pool.query('UPDATE password_reset_otps SET attempts = attempts + 1 WHERE id = ?', [activeOtpRecord.id]);
            }
        }
        const remaining = 4 - (activeOtpRecord.attempts || 0);
        throw new Error(`Invalid OTP code. ${remaining > 0 ? `${remaining} attempt(s) remaining.` : 'This OTP has been invalidated. Please request a new OTP.'}`);
    }
    // ─── OTP Verified — Reset Password ────────────────────────────────
    const newPasswordHash = await bcryptjs_1.default.hash(newPassword, 10);
    // Update password in database
    if (userType === 'admin') {
        if ((0, connection_1.isFallback)()) {
            const admin = connection_1.fallbackDb.admins.find(a => a.email.toLowerCase() === cleanEmail);
            if (!admin)
                throw new Error('Reseller Admin account not found');
            admin.password_hash = newPasswordHash;
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [res] = await pool.query('UPDATE admins SET password_hash = ? WHERE LOWER(email) = ?', [newPasswordHash, cleanEmail]);
                if (res.affectedRows === 0)
                    throw new Error('Reseller Admin account not found');
            }
        }
    }
    else {
        if ((0, connection_1.isFallback)()) {
            const user = connection_1.fallbackDb.users.find(u => u.email.toLowerCase() === cleanEmail);
            if (!user)
                throw new Error('Client User account not found');
            user.password_hash = newPasswordHash;
            user.must_reset_password = 0;
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [res] = await pool.query('UPDATE users SET password_hash = ?, must_reset_password = 0 WHERE LOWER(email) = ?', [newPasswordHash, cleanEmail]);
                if (res.affectedRows === 0)
                    throw new Error('Client User account not found');
            }
        }
    }
    // Mark OTP as used (single-use enforcement)
    if ((0, connection_1.isFallback)()) {
        activeOtpRecord.is_used = true;
    }
    else {
        const pool = await (0, connection_1.getDbPool)();
        if (pool) {
            await pool.query('UPDATE password_reset_otps SET is_used = 1 WHERE id = ?', [activeOtpRecord.id]);
        }
    }
    // Invalidate ALL remaining active OTPs for this user (cleanup)
    if (!(0, connection_1.isFallback)()) {
        const pool = await (0, connection_1.getDbPool)();
        if (pool) {
            await pool.query('UPDATE password_reset_otps SET is_used = 1 WHERE LOWER(email) = ? AND user_type = ? AND is_used = 0', [cleanEmail, userType]);
        }
    }
    return {
        success: true,
        message: 'Password reset successfully! You can now log in with your new password.'
    };
}
