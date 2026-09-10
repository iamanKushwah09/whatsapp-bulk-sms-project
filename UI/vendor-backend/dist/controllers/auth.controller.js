"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.changePassword = changePassword;
exports.sendPasswordResetOtp = sendPasswordResetOtp;
exports.verifyOtpAndReset = verifyOtpAndReset;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const connection_1 = require("../db/connection");
const otp_service_1 = require("../services/otp.service");
// ─── Authenticated Change Password (Requires old_password) ──────────────────
async function changePassword(req, res) {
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
            let adminRecord = null;
            if ((0, connection_1.isFallback)()) {
                adminRecord = connection_1.fallbackDb.admins.find(a => a.id === admin.id);
            }
            else {
                const pool = await (0, connection_1.getDbPool)();
                if (pool) {
                    const [rows] = await pool.query('SELECT * FROM admins WHERE id = ?', [admin.id]);
                    if (rows.length > 0)
                        adminRecord = rows[0];
                }
            }
            if (!adminRecord) {
                return res.status(404).json({ error: 'Admin account not found' });
            }
            const isOldMatch = await bcryptjs_1.default.compare(old_password, adminRecord.password_hash);
            if (!isOldMatch) {
                return res.status(400).json({ error: 'Incorrect current password' });
            }
            const newHash = await bcryptjs_1.default.hash(new_password, 10);
            if ((0, connection_1.isFallback)()) {
                adminRecord.password_hash = newHash;
            }
            else {
                const pool = await (0, connection_1.getDbPool)();
                if (pool) {
                    await pool.query('UPDATE admins SET password_hash = ? WHERE id = ?', [newHash, admin.id]);
                }
            }
            return res.json({ message: 'Admin password updated successfully' });
        }
        // 2. Client User Change Password
        if (user) {
            let userRecord = null;
            if ((0, connection_1.isFallback)()) {
                userRecord = connection_1.fallbackDb.users.find(u => u.id === user.id);
            }
            else {
                const pool = await (0, connection_1.getDbPool)();
                if (pool) {
                    const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [user.id]);
                    if (rows.length > 0)
                        userRecord = rows[0];
                }
            }
            if (!userRecord) {
                return res.status(404).json({ error: 'User account not found' });
            }
            const isOldMatch = await bcryptjs_1.default.compare(old_password, userRecord.password_hash);
            if (!isOldMatch) {
                return res.status(400).json({ error: 'Incorrect current password' });
            }
            const newHash = await bcryptjs_1.default.hash(new_password, 10);
            if ((0, connection_1.isFallback)()) {
                userRecord.password_hash = newHash;
                userRecord.must_reset_password = 0;
            }
            else {
                const pool = await (0, connection_1.getDbPool)();
                if (pool) {
                    await pool.query('UPDATE users SET password_hash = ?, must_reset_password = 0 WHERE id = ?', [newHash, user.id]);
                }
            }
            return res.json({ message: 'User password updated successfully' });
        }
        return res.status(400).json({ error: 'Unable to process request' });
    }
    catch (error) {
        console.error('Change password error:', error);
        return res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
    }
}
// ─── Public Forgot Password: Send OTP to Email ─────────────────────────────
async function sendPasswordResetOtp(req, res) {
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
        let determinedType = user_type === 'admin' ? 'admin' : 'user';
        // Auto-detect account type if not specified
        if (!user_type || user_type === 'auto') {
            let foundInAdmin = false;
            if ((0, connection_1.isFallback)()) {
                foundInAdmin = connection_1.fallbackDb.admins.some(a => a.email.toLowerCase() === cleanEmail);
            }
            else {
                const pool = await (0, connection_1.getDbPool)();
                if (pool) {
                    const [aRows] = await pool.query('SELECT id FROM admins WHERE LOWER(email) = ?', [cleanEmail]);
                    if (aRows.length > 0)
                        foundInAdmin = true;
                }
            }
            determinedType = foundInAdmin ? 'admin' : 'user';
        }
        // Verify account exists
        let accountExists = false;
        if (determinedType === 'admin') {
            if ((0, connection_1.isFallback)()) {
                accountExists = connection_1.fallbackDb.admins.some(a => a.email.toLowerCase() === cleanEmail);
            }
            else {
                const pool = await (0, connection_1.getDbPool)();
                if (pool) {
                    const [rows] = await pool.query('SELECT id FROM admins WHERE LOWER(email) = ?', [cleanEmail]);
                    if (rows.length > 0)
                        accountExists = true;
                }
            }
        }
        else {
            if ((0, connection_1.isFallback)()) {
                accountExists = connection_1.fallbackDb.users.some(u => u.email.toLowerCase() === cleanEmail);
            }
            else {
                const pool = await (0, connection_1.getDbPool)();
                if (pool) {
                    const [rows] = await pool.query('SELECT id FROM users WHERE LOWER(email) = ?', [cleanEmail]);
                    if (rows.length > 0)
                        accountExists = true;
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
        const result = await (0, otp_service_1.generateAndSendOtp)(cleanEmail, determinedType);
        // Return ONLY success/message — NEVER return OTP, user_type detection, or internal state
        return res.json({
            success: result.success,
            message: `If an account with this email exists, a 6-digit OTP has been sent. Please check your inbox and spam folder.`
        });
    }
    catch (error) {
        console.error('Send OTP error:', error);
        // Don't leak specific error details about rate limits, etc. for security
        const userMessage = error.message?.includes('Too many OTP requests')
            ? error.message
            : 'Failed to process request. Please try again later.';
        return res.status(429).json({ error: userMessage });
    }
}
// ─── Public Forgot Password: Verify OTP & Reset Password ───────────────────
async function verifyOtpAndReset(req, res) {
    try {
        const { email, otp, new_password, user_type } = req.body;
        if (!email || !otp || !new_password) {
            return res.status(400).json({ error: 'Email, OTP, and new password are required' });
        }
        const targetType = user_type === 'admin' ? 'admin' : 'user';
        const result = await (0, otp_service_1.verifyOtpAndResetPassword)(email, otp, new_password, targetType);
        return res.json(result);
    }
    catch (error) {
        console.error('Verify OTP error:', error);
        return res.status(400).json({ error: error.message || 'Failed to verify OTP' });
    }
}
