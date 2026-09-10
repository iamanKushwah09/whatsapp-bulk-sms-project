"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.login = login;
exports.changePassword = changePassword;
exports.sendPasswordResetOtp = sendPasswordResetOtp;
exports.verifyOtpAndReset = verifyOtpAndReset;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const connection_1 = require("../db/connection");
const otp_service_1 = require("../services/otp.service");
// ─── Super Admin Login ───────────────────────────────────────────────────────
async function login(req, res) {
    try {
        const { email, password } = req.body;
        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password are required' });
        }
        let adminUser = null;
        if ((0, connection_1.isFallback)()) {
            adminUser = connection_1.fallbackDb.super_admins.find(a => a.email === email);
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [rows] = await pool.query('SELECT * FROM super_admins WHERE email = ?', [email]);
                if (rows.length > 0)
                    adminUser = rows[0];
            }
        }
        if (!adminUser) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        const isValidPassword = await bcryptjs_1.default.compare(password, adminUser.password_hash);
        if (!isValidPassword) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        const secret = process.env.JWT_SECRET || 'super_admin_jwt_secret_key_2026';
        const token = jsonwebtoken_1.default.sign({ id: adminUser.id, email: adminUser.email, name: adminUser.name, role: 'super_admin' }, secret, { expiresIn: '1d' });
        return res.json({
            message: 'Super Admin login successful',
            token,
            superAdmin: { id: adminUser.id, name: adminUser.name, email: adminUser.email }
        });
    }
    catch (error) {
        console.error('Super admin login error:', error);
        return res.status(500).json({ error: 'Internal server error' });
    }
}
// ─── Authenticated Change Password (Requires old_password) ──────────────────
async function changePassword(req, res) {
    try {
        const adminPayload = req.superAdmin;
        if (!adminPayload) {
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
        let adminRecord = null;
        if ((0, connection_1.isFallback)()) {
            adminRecord = connection_1.fallbackDb.super_admins.find(a => a.id === adminPayload.id);
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [rows] = await pool.query('SELECT * FROM super_admins WHERE id = ?', [adminPayload.id]);
                if (rows.length > 0)
                    adminRecord = rows[0];
            }
        }
        if (!adminRecord) {
            return res.status(404).json({ error: 'Super Admin account not found' });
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
                await pool.query('UPDATE super_admins SET password_hash = ? WHERE id = ?', [newHash, adminPayload.id]);
            }
        }
        return res.json({ message: 'Super Admin password updated successfully' });
    }
    catch (error) {
        console.error('Change password error:', error);
        return res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
    }
}
// ─── Public Forgot Password: Send OTP to Email ─────────────────────────────
async function sendPasswordResetOtp(req, res) {
    try {
        const { email } = req.body;
        if (!email) {
            return res.status(400).json({ error: 'Email address is required' });
        }
        const cleanEmail = String(email).trim().toLowerCase();
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(cleanEmail)) {
            return res.status(400).json({ error: 'Please enter a valid email address' });
        }
        // Verify account exists
        let accountExists = false;
        if ((0, connection_1.isFallback)()) {
            accountExists = connection_1.fallbackDb.super_admins.some(a => a.email.toLowerCase() === cleanEmail);
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [rows] = await pool.query('SELECT id FROM super_admins WHERE LOWER(email) = ?', [cleanEmail]);
                if (rows.length > 0)
                    accountExists = true;
            }
        }
        // Generic message to prevent email enumeration
        if (!accountExists) {
            console.warn(`[Super Admin OTP] Password reset requested for non-existent email: ${cleanEmail}`);
            return res.json({
                success: true,
                message: `If an account with this email exists, a 6-digit OTP has been sent. Please check your inbox and spam folder.`
            });
        }
        const result = await (0, otp_service_1.generateAndSendOtp)(cleanEmail);
        return res.json({
            success: result.success,
            message: `If an account with this email exists, a 6-digit OTP has been sent. Please check your inbox and spam folder.`
        });
    }
    catch (error) {
        console.error('Send OTP error:', error);
        const userMessage = error.message?.includes('Too many OTP requests')
            ? error.message
            : 'Failed to process request. Please try again later.';
        return res.status(429).json({ error: userMessage });
    }
}
// ─── Public Forgot Password: Verify OTP & Reset Password ───────────────────
async function verifyOtpAndReset(req, res) {
    try {
        const { email, otp, new_password } = req.body;
        if (!email || !otp || !new_password) {
            return res.status(400).json({ error: 'Email, OTP, and new password are required' });
        }
        const result = await (0, otp_service_1.verifyOtpAndResetPassword)(email, otp, new_password);
        return res.json(result);
    }
    catch (error) {
        console.error('Verify OTP error:', error);
        return res.status(400).json({ error: error.message || 'Failed to verify OTP' });
    }
}
