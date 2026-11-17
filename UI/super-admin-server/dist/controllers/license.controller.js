"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createLicense = createLicense;
exports.updateLicense = updateLicense;
exports.getLicenseQuotaHistory = getLicenseQuotaHistory;
exports.deleteLicense = deleteLicense;
exports.listLicenses = listLicenses;
exports.revokeLicense = revokeLicense;
exports.reactivateLicense = reactivateLicense;
exports.verifyLicense = verifyLicense;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const uuid_1 = require("uuid");
const connection_1 = require("../db/connection");
const crypto_1 = require("../utils/crypto");
function toMySQLDateTime(date) {
    return date.toISOString().slice(0, 19).replace('T', ' ');
}
async function logLicenseQuotaHistory(data) {
    try {
        if ((0, connection_1.isFallback)()) {
            connection_1.fallbackDb.license_quota_history.push({
                id: connection_1.fallbackDb.license_quota_history.length + 1,
                ...data,
                created_at: toMySQLDateTime(new Date())
            });
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                await pool.query(`INSERT INTO license_quota_history 
           (license_id, admin_email, admin_name, sms_assigned, total_quota_after, validity_days, expires_at, action_type, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
                    data.license_id,
                    data.admin_email,
                    data.admin_name,
                    data.sms_assigned,
                    data.total_quota_after,
                    data.validity_days,
                    data.expires_at,
                    data.action_type,
                    data.notes || null
                ]);
            }
        }
    }
    catch (err) {
        console.error('Failed to log license quota history:', err);
    }
}
// Super Admin Endpoint: Create & Issue a new License (or update existing active license for email)
async function createLicense(req, res) {
    try {
        const { admin_email, admin_name, max_users, sms_quota_total, allowed_modes, validity_days, force_new } = req.body;
        if (!admin_email || !admin_name) {
            return res.status(400).json({ error: 'admin_email and admin_name are required' });
        }
        const cleanEmail = String(admin_email).trim();
        const cleanName = String(admin_name).trim();
        // Check if active license already exists for this email
        let existingLicense = null;
        if ((0, connection_1.isFallback)()) {
            existingLicense = connection_1.fallbackDb.licenses.find(l => l.admin_email.toLowerCase() === cleanEmail.toLowerCase() && l.status === 'active');
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [rows] = await pool.query("SELECT * FROM licenses WHERE LOWER(admin_email) = LOWER(?) AND status = 'active' ORDER BY id DESC LIMIT 1", [cleanEmail]);
                if (rows.length > 0)
                    existingLicense = rows[0];
            }
        }
        const maxUsersLimit = Number(max_users) || 5;
        const smsQuota = Number(sms_quota_total) || 1000;
        const modes = Array.isArray(allowed_modes) && allowed_modes.length > 0 ? allowed_modes : ['mode1', 'mode2', 'mode3'];
        const days = Number(validity_days) > 0 ? Number(validity_days) : 365;
        const issuedDate = new Date();
        const expiresDate = new Date(issuedDate.getTime() + days * 24 * 60 * 60 * 1000);
        const issued_at = toMySQLDateTime(issuedDate);
        const expires_at = toMySQLDateTime(expiresDate);
        // If existing active license found and force_new is not requested, update in-place
        if (existingLicense && !force_new) {
            const license_id = existingLicense.license_id;
            const tokenPayload = {
                license_id,
                admin_email: cleanEmail,
                admin_name: cleanName,
                max_users: maxUsersLimit,
                sms_quota_total: smsQuota,
                allowed_modes: modes,
                issued_at: existingLicense.issued_at || issued_at,
                expires_at
            };
            const license_token = (0, crypto_1.signLicenseToken)(tokenPayload);
            if ((0, connection_1.isFallback)()) {
                existingLicense.admin_name = cleanName;
                existingLicense.max_users = maxUsersLimit;
                existingLicense.sms_quota_total = smsQuota;
                existingLicense.allowed_modes = JSON.stringify(modes);
                existingLicense.expires_at = expires_at;
                existingLicense.license_token = license_token;
            }
            else {
                const pool = await (0, connection_1.getDbPool)();
                if (pool) {
                    await pool.query(`UPDATE licenses 
             SET admin_name = ?, max_users = ?, sms_quota_total = ?, allowed_modes = ?, 
                 expires_at = ?, license_token = ?
             WHERE license_id = ?`, [cleanName, maxUsersLimit, smsQuota, JSON.stringify(modes), expires_at, license_token, license_id]);
                }
            }
            await logLicenseQuotaHistory({
                license_id,
                admin_email: cleanEmail,
                admin_name: cleanName,
                sms_assigned: smsQuota - (existingLicense.sms_quota_total || 0),
                total_quota_after: smsQuota,
                validity_days: days,
                expires_at,
                action_type: 'renewed',
                notes: `License renewed with ${smsQuota} total SMS and ${days} days validity`
            });
            return res.status(200).json({
                message: `Existing license for ${cleanEmail} updated and renewed successfully`,
                license: {
                    ...existingLicense,
                    admin_name: cleanName,
                    max_users: maxUsersLimit,
                    sms_quota_total: smsQuota,
                    allowed_modes: modes,
                    expires_at,
                    license_token
                }
            });
        }
        // Otherwise generate a new license
        const license_id = (0, uuid_1.v4)();
        const tokenPayload = {
            license_id,
            admin_email: cleanEmail,
            admin_name: cleanName,
            max_users: maxUsersLimit,
            sms_quota_total: smsQuota,
            allowed_modes: modes,
            issued_at,
            expires_at
        };
        const license_token = (0, crypto_1.signLicenseToken)(tokenPayload);
        const licenseRecord = {
            id: (0, connection_1.isFallback)() ? connection_1.fallbackDb.licenses.length + 1 : undefined,
            license_id,
            admin_email: cleanEmail,
            admin_name: cleanName,
            max_users: maxUsersLimit,
            sms_quota_total: smsQuota,
            allowed_modes: JSON.stringify(modes),
            issued_at,
            expires_at,
            status: 'active',
            license_token,
            last_checked_at: null,
            last_reported_sms_used: 0,
            last_reported_active_users: 0,
            created_at: toMySQLDateTime(new Date())
        };
        if ((0, connection_1.isFallback)()) {
            connection_1.fallbackDb.licenses.push(licenseRecord);
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                await pool.query(`INSERT INTO licenses 
          (license_id, admin_email, admin_name, max_users, sms_quota_total, allowed_modes, issued_at, expires_at, status, license_token)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
                    license_id,
                    cleanEmail,
                    cleanName,
                    maxUsersLimit,
                    smsQuota,
                    JSON.stringify(modes),
                    issued_at,
                    expires_at,
                    'active',
                    license_token
                ]);
            }
        }
        await logLicenseQuotaHistory({
            license_id,
            admin_email: cleanEmail,
            admin_name: cleanName,
            sms_assigned: smsQuota,
            total_quota_after: smsQuota,
            validity_days: days,
            expires_at,
            action_type: 'issued',
            notes: `New license issued with ${smsQuota} SMS and ${days} days validity`
        });
        return res.status(201).json({
            message: 'License issued successfully',
            license: {
                ...licenseRecord,
                allowed_modes: modes
            }
        });
    }
    catch (error) {
        console.error('Create license error:', error);
        return res.status(500).json({ error: error.message || 'Failed to create license' });
    }
}
// Super Admin Endpoint: Update an existing License
async function updateLicense(req, res) {
    try {
        const { license_id } = req.params;
        const { admin_email, admin_name, max_users, sms_quota_total, allowed_modes, validity_days, status } = req.body;
        let dbLicense = null;
        if ((0, connection_1.isFallback)()) {
            dbLicense = connection_1.fallbackDb.licenses.find(l => l.license_id === license_id);
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [rows] = await pool.query('SELECT * FROM licenses WHERE license_id = ?', [license_id]);
                if (rows.length > 0)
                    dbLicense = rows[0];
            }
        }
        if (!dbLicense) {
            return res.status(404).json({ error: 'License not found' });
        }
        const updatedEmail = admin_email ? String(admin_email).trim() : dbLicense.admin_email;
        const updatedName = admin_name ? String(admin_name).trim() : dbLicense.admin_name;
        const updatedMaxUsers = Number(max_users) > 0 ? Number(max_users) : dbLicense.max_users;
        const updatedSmsQuota = Number(sms_quota_total) >= 0 ? Number(sms_quota_total) : dbLicense.sms_quota_total;
        const updatedModes = Array.isArray(allowed_modes) && allowed_modes.length > 0
            ? allowed_modes
            : (typeof dbLicense.allowed_modes === 'string' ? JSON.parse(dbLicense.allowed_modes) : dbLicense.allowed_modes);
        const updatedStatus = status || dbLicense.status;
        let expiresDate = new Date(dbLicense.expires_at);
        if (Number(validity_days) > 0) {
            expiresDate = new Date(Date.now() + Number(validity_days) * 24 * 60 * 60 * 1000);
        }
        const expires_at = toMySQLDateTime(expiresDate);
        const tokenPayload = {
            license_id,
            admin_email: updatedEmail,
            admin_name: updatedName,
            max_users: updatedMaxUsers,
            sms_quota_total: updatedSmsQuota,
            allowed_modes: updatedModes,
            issued_at: dbLicense.issued_at,
            expires_at
        };
        const license_token = (0, crypto_1.signLicenseToken)(tokenPayload);
        if ((0, connection_1.isFallback)()) {
            dbLicense.admin_email = updatedEmail;
            dbLicense.admin_name = updatedName;
            dbLicense.max_users = updatedMaxUsers;
            dbLicense.sms_quota_total = updatedSmsQuota;
            dbLicense.allowed_modes = JSON.stringify(updatedModes);
            dbLicense.expires_at = expires_at;
            dbLicense.status = updatedStatus;
            dbLicense.license_token = license_token;
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                await pool.query(`UPDATE licenses 
           SET admin_email = ?, admin_name = ?, max_users = ?, sms_quota_total = ?, 
               allowed_modes = ?, expires_at = ?, status = ?, license_token = ?
           WHERE license_id = ?`, [
                    updatedEmail,
                    updatedName,
                    updatedMaxUsers,
                    updatedSmsQuota,
                    JSON.stringify(updatedModes),
                    expires_at,
                    updatedStatus,
                    license_token,
                    license_id
                ]);
            }
        }
        // Direct password reset by Super Admin without OTP or old password
        const adminProvidedPassword = req.body.user_password || req.body.password;
        if (adminProvidedPassword && String(adminProvidedPassword).trim().length >= 6) {
            const pHash = await bcryptjs_1.default.hash(String(adminProvidedPassword).trim(), 10);
            try {
                const pool = await (0, connection_1.getDbPool)();
                if (pool) {
                    await pool.query('UPDATE wa_cloud_standalone.users SET password_hash = ? WHERE LOWER(email) = ?', [pHash, updatedEmail.toLowerCase()]).catch(() => null);
                    await pool.query('UPDATE vendor_db.users SET password_hash = ? WHERE LOWER(email) = ?', [pHash, updatedEmail.toLowerCase()]).catch(() => null);
                    await pool.query('UPDATE vendor_db.admins SET password_hash = ? WHERE LOWER(email) = ?', [pHash, updatedEmail.toLowerCase()]).catch(() => null);
                    console.log(`[SuperAdmin] Directly updated client user password for ${updatedEmail}`);
                }
            }
            catch (err) {
                console.warn('[SuperAdmin] Failed to sync password to user DB:', err.message);
            }
        }
        const quotaDiff = updatedSmsQuota - (dbLicense.sms_quota_total || 0);
        const actionType = quotaDiff > 0 ? 'quota_added' : (Number(validity_days) > 0 ? 'renewed' : 'updated');
        await logLicenseQuotaHistory({
            license_id,
            admin_email: updatedEmail,
            admin_name: updatedName,
            sms_assigned: quotaDiff > 0 ? quotaDiff : 0,
            total_quota_after: updatedSmsQuota,
            validity_days: Number(validity_days) > 0 ? Number(validity_days) : Math.round((expiresDate.getTime() - Date.now()) / (24 * 3600 * 1000)),
            expires_at,
            action_type: actionType,
            notes: `License updated: total SMS ${updatedSmsQuota}, status: ${updatedStatus}`
        });
        return res.json({
            message: 'License updated successfully',
            license: {
                license_id,
                admin_email: updatedEmail,
                admin_name: updatedName,
                max_users: updatedMaxUsers,
                sms_quota_total: updatedSmsQuota,
                allowed_modes: updatedModes,
                expires_at,
                status: updatedStatus,
                license_token
            }
        });
    }
    catch (error) {
        console.error('Update license error:', error);
        return res.status(500).json({ error: error.message || 'Failed to update license' });
    }
}
// Super Admin Endpoint: Get License Quota Assignment History
async function getLicenseQuotaHistory(req, res) {
    try {
        const { license_id } = req.params;
        let historyList = [];
        if ((0, connection_1.isFallback)()) {
            if (license_id && license_id !== 'all') {
                historyList = connection_1.fallbackDb.license_quota_history.filter(h => h.license_id === license_id);
            }
            else {
                historyList = connection_1.fallbackDb.license_quota_history;
            }
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                if (license_id && license_id !== 'all') {
                    const [rows] = await pool.query('SELECT * FROM license_quota_history WHERE license_id = ? ORDER BY id DESC', [license_id]);
                    historyList = rows;
                }
                else {
                    const [rows] = await pool.query('SELECT * FROM license_quota_history ORDER BY id DESC LIMIT 200');
                    historyList = rows;
                }
            }
        }
        return res.json({ history: historyList });
    }
    catch (error) {
        console.error('getLicenseQuotaHistory error:', error);
        return res.status(500).json({ error: 'Failed to fetch license quota history' });
    }
}
// Super Admin Endpoint: Delete License
async function deleteLicense(req, res) {
    try {
        const { license_id } = req.params;
        if ((0, connection_1.isFallback)()) {
            const idx = connection_1.fallbackDb.licenses.findIndex(l => l.license_id === license_id);
            if (idx === -1)
                return res.status(404).json({ error: 'License not found' });
            connection_1.fallbackDb.licenses.splice(idx, 1);
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [result] = await pool.query('DELETE FROM licenses WHERE license_id = ?', [license_id]);
                if (result.affectedRows === 0) {
                    return res.status(404).json({ error: 'License not found' });
                }
            }
        }
        return res.json({ message: `License ${license_id} successfully deleted`, license_id });
    }
    catch (error) {
        return res.status(500).json({ error: error.message || 'Failed to delete license' });
    }
}
// Super Admin Endpoint: List all licenses
async function listLicenses(req, res) {
    try {
        let licensesList = [];
        if ((0, connection_1.isFallback)()) {
            licensesList = connection_1.fallbackDb.licenses.map(lic => ({
                ...lic,
                allowed_modes: typeof lic.allowed_modes === 'string' ? JSON.parse(lic.allowed_modes) : lic.allowed_modes
            }));
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [rows] = await pool.query('SELECT * FROM licenses ORDER BY id DESC');
                licensesList = rows.map((r) => ({
                    ...r,
                    allowed_modes: typeof r.allowed_modes === 'string' ? JSON.parse(r.allowed_modes) : r.allowed_modes
                }));
            }
        }
        return res.json({ licenses: licensesList });
    }
    catch (error) {
        console.error('List licenses error:', error);
        return res.status(500).json({ error: 'Failed to fetch licenses' });
    }
}
// Super Admin Endpoint: Revoke License
async function revokeLicense(req, res) {
    try {
        const { license_id } = req.params;
        if ((0, connection_1.isFallback)()) {
            const lic = connection_1.fallbackDb.licenses.find(l => l.license_id === license_id);
            if (!lic)
                return res.status(404).json({ error: 'License not found' });
            lic.status = 'revoked';
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [result] = await pool.query("UPDATE licenses SET status = 'revoked' WHERE license_id = ?", [license_id]);
                if (result.affectedRows === 0) {
                    return res.status(404).json({ error: 'License not found' });
                }
            }
        }
        return res.json({ message: `License ${license_id} successfully revoked`, license_id, status: 'revoked' });
    }
    catch (error) {
        return res.status(500).json({ error: 'Failed to revoke license' });
    }
}
// Super Admin Endpoint: Reactivate License
async function reactivateLicense(req, res) {
    try {
        const { license_id } = req.params;
        if ((0, connection_1.isFallback)()) {
            const lic = connection_1.fallbackDb.licenses.find(l => l.license_id === license_id);
            if (!lic)
                return res.status(404).json({ error: 'License not found' });
            lic.status = 'active';
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [result] = await pool.query("UPDATE licenses SET status = 'active' WHERE license_id = ?", [license_id]);
                if (result.affectedRows === 0) {
                    return res.status(404).json({ error: 'License not found' });
                }
            }
        }
        return res.json({ message: `License ${license_id} successfully reactivated`, license_id, status: 'active' });
    }
    catch (error) {
        return res.status(500).json({ error: 'Failed to reactivate license' });
    }
}
// PUBLIC PHONE-HOME API: /api/verify-license
// Called periodically and on sensitive ops by vendor-backend instances
async function verifyLicense(req, res) {
    try {
        const { license_id, license_key, sms_used_count, active_user_count } = req.body;
        const token = (license_key || req.headers['x-license-key']);
        if (!license_id || !token) {
            return res.status(400).json({ valid: false, reason: 'license_id and license_key are required' });
        }
        // Verify RS256 JWT signature or decode payload
        const verifiedPayload = (0, crypto_1.verifyLicenseToken)(token);
        let dbLicense = null;
        let modesConfig = [];
        if ((0, connection_1.isFallback)()) {
            dbLicense = connection_1.fallbackDb.licenses.find(l => l.license_id === license_id);
            modesConfig = connection_1.fallbackDb.mode_config;
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [rows] = await pool.query('SELECT * FROM licenses WHERE license_id = ?', [license_id]);
                if (rows.length > 0)
                    dbLicense = rows[0];
                const [mRows] = await pool.query('SELECT * FROM mode_config');
                modesConfig = mRows;
            }
        }
        // If not found in DB but token is structurally valid and contains payload, restore record
        if (!dbLicense && verifiedPayload && verifiedPayload.license_id === license_id) {
            const restored = {
                license_id: verifiedPayload.license_id,
                admin_email: verifiedPayload.admin_email || 'admin@vendor.com',
                admin_name: verifiedPayload.admin_name || 'Reseller Admin',
                max_users: verifiedPayload.max_users || 5,
                sms_quota_total: verifiedPayload.sms_quota_total || 1000,
                allowed_modes: JSON.stringify(verifiedPayload.allowed_modes || ['mode1', 'mode2']),
                issued_at: verifiedPayload.issued_at || new Date().toISOString(),
                expires_at: verifiedPayload.expires_at || new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString(),
                status: 'active',
                license_token: token
            };
            if ((0, connection_1.isFallback)()) {
                connection_1.fallbackDb.licenses.push(restored);
            }
            else {
                const pool = await (0, connection_1.getDbPool)();
                if (pool) {
                    await pool.query(`INSERT INTO licenses (license_id, admin_email, admin_name, max_users, sms_quota_total, allowed_modes, issued_at, expires_at, status, license_token)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [restored.license_id, restored.admin_email, restored.admin_name, restored.max_users, restored.sms_quota_total, restored.allowed_modes, restored.issued_at, restored.expires_at, 'active', token]);
                }
            }
            dbLicense = restored;
        }
        if (!dbLicense) {
            return res.status(404).json({ valid: false, reason: 'License record not found on central server' });
        }
        if (dbLicense.status !== 'active') {
            return res.status(403).json({
                valid: false,
                status: dbLicense.status,
                reason: `License is currently ${dbLicense.status}`
            });
        }
        // Check expiration date
        if (new Date(dbLicense.expires_at) < new Date()) {
            return res.status(403).json({ valid: false, status: 'expired', reason: 'License has expired' });
        }
        // Update phone-home tracking stats
        const now = toMySQLDateTime(new Date());
        const reportedSms = Number(sms_used_count) || 0;
        const reportedUsers = Number(active_user_count) || 0;
        let currentUsedSms = 0;
        if ((0, connection_1.isFallback)()) {
            dbLicense.last_checked_at = now;
            dbLicense.last_reported_sms_used = Math.max(dbLicense.last_reported_sms_used || 0, reportedSms);
            dbLicense.last_reported_active_users = Math.max(dbLicense.last_reported_active_users || 0, reportedUsers);
            currentUsedSms = dbLicense.last_reported_sms_used;
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                await pool.query(`UPDATE licenses 
           SET last_checked_at = ?, 
               last_reported_sms_used = GREATEST(COALESCE(last_reported_sms_used, 0), ?), 
               last_reported_active_users = GREATEST(COALESCE(last_reported_active_users, 0), ?) 
           WHERE license_id = ?`, [now, reportedSms, reportedUsers, license_id]);
                const [freshRows] = await pool.query('SELECT last_reported_sms_used FROM licenses WHERE license_id = ?', [license_id]);
                if (freshRows && freshRows.length > 0) {
                    currentUsedSms = Number(freshRows[0].last_reported_sms_used) || 0;
                }
                else {
                    currentUsedSms = Math.max(Number(dbLicense.last_reported_sms_used) || 0, reportedSms);
                }
            }
        }
        const parsedModes = typeof dbLicense.allowed_modes === 'string' ? JSON.parse(dbLicense.allowed_modes) : dbLicense.allowed_modes;
        return res.json({
            valid: true,
            status: 'active',
            license: {
                license_id: dbLicense.license_id,
                admin_email: dbLicense.admin_email,
                admin_name: dbLicense.admin_name,
                max_users: dbLicense.max_users,
                sms_quota_total: dbLicense.sms_quota_total,
                sms_quota_used: currentUsedSms,
                sms_quota_remaining: Math.max(0, (dbLicense.sms_quota_total || 0) - currentUsedSms),
                allowed_modes: parsedModes,
                expires_at: dbLicense.expires_at
            },
            sms_quota_total: dbLicense.sms_quota_total,
            sms_quota_used: currentUsedSms,
            sms_quota_remaining: Math.max(0, (dbLicense.sms_quota_total || 0) - currentUsedSms),
            global_mode_configs: modesConfig.map(m => ({
                mode_key: m.mode_key,
                display_name: m.display_name,
                enabled_globally: Boolean(m.enabled_globally),
                priority: m.priority
            }))
        });
    }
    catch (error) {
        console.error('Verify license error:', error);
        return res.status(500).json({ valid: false, reason: 'Internal server error verifying license' });
    }
}
