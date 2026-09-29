"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getActivationStatus = getActivationStatus;
exports.syncLicenseStatus = syncLicenseStatus;
exports.activateVendorSystem = activateVendorSystem;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const connection_1 = require("../db/connection");
const phoneHome_service_1 = require("../services/phoneHome.service");
async function getActivationStatus(req, res) {
    try {
        const shouldSync = req.query.sync === 'true';
        let cached = (0, phoneHome_service_1.getCachedLicense)();
        if (shouldSync || !cached) {
            cached = await (0, phoneHome_service_1.performPhoneHomeCheck)();
        }
        const hasLicense = Boolean(process.env.LICENSE_ID && process.env.LICENSE_KEY);
        const valid = Boolean(cached && cached.valid);
        const status = cached?.status || (hasLicense ? 'unverified' : 'unactivated');
        const isGrace = Boolean(cached?.grace_period_active);
        let message = 'License is active and valid';
        if (isGrace) {
            message = `Offline Grace Period Active: Central license server unreachable. ${cached?.grace_hours_remaining || 0} hours remaining.`;
        }
        else if (!valid) {
            message = status === 'grace_expired'
                ? '5-day offline grace period has expired without contacting central server. Operations locked.'
                : `License is currently ${status}`;
        }
        return res.json({
            activated: valid,
            valid,
            has_license: hasLicense,
            license_id: cached?.license_id || process.env.LICENSE_ID || null,
            admin_email: cached?.admin_email || null,
            admin_name: cached?.admin_name || null,
            status,
            max_users: cached?.max_users || 0,
            sms_quota_total: cached?.sms_quota_total || 0,
            allowed_modes: cached?.allowed_modes || [],
            last_synced_at: cached?.last_synced_at || null,
            last_successful_sync_at: cached?.last_successful_sync_at || null,
            grace_period_active: isGrace,
            grace_hours_remaining: cached?.grace_hours_remaining || 0,
            message
        });
    }
    catch (error) {
        return res.json({ activated: false, valid: false, error: error.message });
    }
}
async function syncLicenseStatus(req, res) {
    try {
        const result = await (0, phoneHome_service_1.performPhoneHomeCheck)();
        return res.json({
            success: true,
            valid: Boolean(result?.valid),
            status: result?.status || 'revoked',
            license_id: result?.license_id || process.env.LICENSE_ID || null,
            message: result?.valid ? 'License is active and verified!' : `License is currently ${result?.status || 'revoked'}`
        });
    }
    catch (error) {
        return res.status(500).json({ success: false, error: error.message || 'Failed to sync license status' });
    }
}
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
async function activateVendorSystem(req, res) {
    try {
        const { license_id, license_key, admin_password } = req.body;
        if (!license_id || !license_key) {
            return res.status(400).json({ error: 'license_id and license_key are required for first-run activation' });
        }
        const passwordToUse = admin_password || 'Admin@123456';
        // Perform verification phone-home ping to central super-admin-server
        const licenseInfo = await (0, phoneHome_service_1.performPhoneHomeCheck)(license_id.trim(), license_key.trim());
        if (!licenseInfo || !licenseInfo.valid) {
            const reason = licenseInfo?.status === 'revoked'
                ? 'License has been revoked by Super Admin'
                : licenseInfo?.status === 'expired'
                    ? 'License has expired'
                    : 'Invalid license key or token signature mismatch';
            return res.status(400).json({
                error: `Activation failed: ${reason}`
            });
        }
        // Save active license details into environment runtime variables and .env
        process.env.LICENSE_ID = license_id.trim();
        process.env.LICENSE_KEY = license_key.trim();
        try {
            const envPath = path_1.default.resolve(__dirname, '../../.env');
            if (fs_1.default.existsSync(envPath)) {
                let envContent = fs_1.default.readFileSync(envPath, 'utf-8');
                if (envContent.includes('LICENSE_ID=')) {
                    envContent = envContent.replace(/LICENSE_ID=.*/g, `LICENSE_ID=${license_id.trim()}`);
                }
                else {
                    envContent += `\nLICENSE_ID=${license_id.trim()}`;
                }
                if (envContent.includes('LICENSE_KEY=')) {
                    envContent = envContent.replace(/LICENSE_KEY=.*/g, `LICENSE_KEY=${license_key.trim()}`);
                }
                else {
                    envContent += `\nLICENSE_KEY=${license_key.trim()}`;
                }
                fs_1.default.writeFileSync(envPath, envContent, 'utf-8');
            }
        }
        catch (e) { }
        // Create or update local Admin account in local DB
        const adminEmail = licenseInfo.admin_email || 'admin@vendor.com';
        const adminName = licenseInfo.admin_name || 'Reseller Admin';
        const password_hash = await bcryptjs_1.default.hash(passwordToUse, 10);
        let createdAdmin = null;
        if ((0, connection_1.isFallback)()) {
            let existing = connection_1.fallbackDb.admins.find(a => a.email === adminEmail);
            if (!existing) {
                existing = {
                    id: connection_1.fallbackDb.admins.length + 1,
                    name: adminName,
                    email: adminEmail,
                    password_hash,
                    license_id_ref: license_id,
                    status: 'active',
                    created_at: new Date().toISOString()
                };
                connection_1.fallbackDb.admins.push(existing);
            }
            else {
                existing.license_id_ref = license_id;
                existing.password_hash = password_hash;
                existing.name = adminName;
            }
            createdAdmin = existing;
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [rows] = await pool.query('SELECT * FROM admins WHERE email = ?', [adminEmail]);
                if (rows.length === 0) {
                    const [result] = await pool.query('INSERT INTO admins (name, email, password_hash, license_id_ref, status) VALUES (?, ?, ?, ?, ?)', [adminName, adminEmail, password_hash, license_id, 'active']);
                    createdAdmin = { id: result.insertId, name: adminName, email: adminEmail, license_id_ref: license_id };
                }
                else {
                    await pool.query('UPDATE admins SET name = ?, password_hash = ?, license_id_ref = ?, status = ? WHERE email = ?', [adminName, password_hash, license_id, 'active', adminEmail]);
                    createdAdmin = { ...rows[0], name: adminName, license_id_ref: license_id };
                }
            }
        }
        const secret = process.env.JWT_SECRET || 'vendor_backend_jwt_secret_key_2026';
        const token = jsonwebtoken_1.default.sign({
            id: createdAdmin.id,
            email: createdAdmin.email,
            name: createdAdmin.name,
            license_id_ref: createdAdmin.license_id_ref,
            role: 'admin'
        }, secret, { expiresIn: '1d' });
        return res.json({
            message: 'Vendor backend successfully activated!',
            token,
            admin: {
                id: createdAdmin.id,
                name: createdAdmin.name,
                email: createdAdmin.email
            },
            activation: {
                admin_email: adminEmail,
                admin_name: adminName,
                license_id,
                max_users: licenseInfo.max_users,
                sms_quota_total: licenseInfo.sms_quota_total,
                allowed_modes: licenseInfo.allowed_modes
            }
        });
    }
    catch (error) {
        console.error('Activation error:', error);
        return res.status(500).json({ error: error.message || 'System activation failed' });
    }
}
