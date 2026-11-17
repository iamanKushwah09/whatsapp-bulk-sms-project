"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GRACE_PERIOD_MS = exports.GRACE_PERIOD_DAYS = void 0;
exports.loadLicenseCacheFromDb = loadLicenseCacheFromDb;
exports.performPhoneHomeCheck = performPhoneHomeCheck;
exports.forceSyncLicense = forceSyncLicense;
exports.getCachedLicense = getCachedLicense;
exports.isModeAllowed = isModeAllowed;
const axios_1 = __importDefault(require("axios"));
const dotenv_1 = __importDefault(require("dotenv"));
const connection_1 = require("../db/connection");
dotenv_1.default.config();
exports.GRACE_PERIOD_DAYS = 5;
exports.GRACE_PERIOD_MS = exports.GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000; // 5 days (120 hours)
let cachedLicense = null;
/**
 * Save verified license state into local MySQL database for persistence across server restarts
 */
async function persistLicenseCacheToDb(license, licenseKey) {
    try {
        if ((0, connection_1.isFallback)()) {
            connection_1.fallbackDb.system_license_cache = [{
                    ...license,
                    license_key: licenseKey,
                    updated_at: new Date()
                }];
            return;
        }
        const pool = await (0, connection_1.getDbPool)();
        if (!pool)
            return;
        await pool.query(`INSERT INTO system_license_cache 
       (id, license_id, license_key, admin_email, admin_name, max_users, sms_quota_total, allowed_modes, expires_at, status, last_successful_sync_at, global_mode_configs)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         license_id = VALUES(license_id),
         license_key = VALUES(license_key),
         admin_email = VALUES(admin_email),
         admin_name = VALUES(admin_name),
         max_users = VALUES(max_users),
         sms_quota_total = VALUES(sms_quota_total),
         allowed_modes = VALUES(allowed_modes),
         expires_at = VALUES(expires_at),
         status = VALUES(status),
         last_successful_sync_at = VALUES(last_successful_sync_at),
         global_mode_configs = VALUES(global_mode_configs),
         updated_at = CURRENT_TIMESTAMP`, [
            license.license_id,
            licenseKey,
            license.admin_email,
            license.admin_name,
            license.max_users,
            license.sms_quota_total,
            JSON.stringify(license.allowed_modes),
            license.expires_at ? new Date(license.expires_at) : null,
            license.status,
            new Date(license.last_successful_sync_at || new Date()),
            JSON.stringify(license.global_mode_configs)
        ]);
    }
    catch (err) {
        console.warn('[PhoneHome] Failed to persist license to local DB cache:', err.message);
    }
}
/**
 * Load cached license state from local MySQL database on server startup
 */
async function loadLicenseCacheFromDb() {
    try {
        if ((0, connection_1.isFallback)()) {
            const record = connection_1.fallbackDb.system_license_cache?.[0];
            if (record) {
                cachedLicense = { ...record };
                return cachedLicense;
            }
            return null;
        }
        const pool = await (0, connection_1.getDbPool)();
        if (!pool)
            return null;
        const [rows] = await pool.query('SELECT * FROM system_license_cache WHERE id = 1 LIMIT 1');
        if (rows && rows.length > 0) {
            const r = rows[0];
            const parsedModes = typeof r.allowed_modes === 'string' ? JSON.parse(r.allowed_modes) : (r.allowed_modes || []);
            const parsedGlobals = typeof r.global_mode_configs === 'string' ? JSON.parse(r.global_mode_configs) : (r.global_mode_configs || []);
            cachedLicense = {
                valid: r.status === 'active' || r.status === 'grace_period',
                status: r.status,
                license_id: r.license_id,
                admin_email: r.admin_email || '',
                admin_name: r.admin_name || '',
                max_users: r.max_users || 0,
                sms_quota_total: r.sms_quota_total || 0,
                allowed_modes: parsedModes,
                expires_at: r.expires_at ? new Date(r.expires_at).toISOString() : '',
                global_mode_configs: parsedGlobals,
                last_synced_at: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
                last_successful_sync_at: r.last_successful_sync_at ? new Date(r.last_successful_sync_at).toISOString() : new Date().toISOString()
            };
            if (!process.env.LICENSE_ID)
                process.env.LICENSE_ID = r.license_id;
            if (!process.env.LICENSE_KEY && r.license_key)
                process.env.LICENSE_KEY = r.license_key;
            console.log(`[PhoneHome] Restored license cache from local DB (License: ${r.license_id}, Last Sync: ${cachedLicense.last_successful_sync_at})`);
            return cachedLicense;
        }
    }
    catch (err) {
        console.warn('[PhoneHome] Failed to load license cache from local DB:', err.message);
    }
    return null;
}
async function performPhoneHomeCheck(licenseId, licenseKey) {
    // If cache is empty in RAM (e.g. server just booted), attempt to restore from DB
    if (!cachedLicense) {
        await loadLicenseCacheFromDb();
    }
    let targetLicenseId = licenseId || process.env.LICENSE_ID;
    let targetLicenseKey = licenseKey || process.env.LICENSE_KEY;
    if (!targetLicenseId || !targetLicenseKey) {
        if (cachedLicense?.license_id) {
            targetLicenseId = cachedLicense.license_id;
        }
        else {
            console.warn('[PhoneHome] LICENSE_ID or LICENSE_KEY missing in environment / parameters.');
            return null;
        }
    }
    // Count local active users and used SMS for this reseller/admin
    let activeUserCount = 0;
    let smsUsedCount = 0;
    try {
        if ((0, connection_1.isFallback)()) {
            const targetAdmin = connection_1.fallbackDb.admins.find(a => (targetLicenseId && a.license_id_ref === targetLicenseId) ||
                (cachedLicense?.admin_email && a.email?.toLowerCase() === cachedLicense.admin_email.toLowerCase()));
            const relevantUsers = targetAdmin ? connection_1.fallbackDb.users.filter(u => u.admin_id === targetAdmin.id) : connection_1.fallbackDb.users;
            activeUserCount = relevantUsers.filter(u => u.status === 'active').length;
            smsUsedCount = relevantUsers.reduce((acc, u) => acc + (u.sms_quota_used || 0), 0);
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                let adminId = null;
                const [adminRows] = await pool.query('SELECT id FROM admins WHERE license_id_ref = ? OR email = ? LIMIT 1', [targetLicenseId || '', cachedLicense?.admin_email || '']);
                if (adminRows && adminRows.length > 0) {
                    adminId = adminRows[0].id;
                }
                if (adminId !== null) {
                    const [uRows] = await pool.query("SELECT COUNT(*) as count FROM users WHERE status = 'active' AND admin_id = ?", [adminId]);
                    activeUserCount = Number(uRows[0]?.count) || 0;
                    const [sRows] = await pool.query('SELECT SUM(sms_quota_used) as total FROM users WHERE admin_id = ?', [adminId]);
                    smsUsedCount = Number(sRows[0]?.total) || 0;
                    const [mRows] = await pool.query("SELECT COUNT(*) as total_msgs FROM wa_messages WHERE status = 'sent' AND user_id IN (SELECT id FROM users WHERE admin_id = ?)", [adminId]);
                    if (mRows && mRows[0]?.total_msgs) {
                        smsUsedCount = Math.max(smsUsedCount, Number(mRows[0].total_msgs));
                    }
                }
                else {
                    const [uRows] = await pool.query("SELECT COUNT(*) as count FROM users WHERE status = 'active'");
                    activeUserCount = Number(uRows[0]?.count) || 0;
                    const [sRows] = await pool.query('SELECT SUM(sms_quota_used) as total FROM users');
                    smsUsedCount = Number(sRows[0]?.total) || 0;
                    const [mRows] = await pool.query("SELECT COUNT(*) as total_msgs FROM wa_messages WHERE status = 'sent'");
                    if (mRows && mRows[0]?.total_msgs) {
                        smsUsedCount = Math.max(smsUsedCount, Number(mRows[0].total_msgs));
                    }
                }
            }
        }
    }
    catch (countErr) {
        console.warn('[PhoneHome] Error gathering local stats:', countErr.message);
    }
    const serverUrl = process.env.SUPER_ADMIN_SERVER_URL || 'http://localhost:4001';
    try {
        const response = await axios_1.default.post(`${serverUrl}/api/verify-license`, {
            license_id: targetLicenseId,
            license_key: targetLicenseKey,
            sms_used_count: smsUsedCount,
            active_user_count: activeUserCount
        }, {
            timeout: 8000,
            validateStatus: () => true
        });
        if (response.data && response.data.valid) {
            const nowIso = new Date().toISOString();
            const serverSmsUsed = Number(response.data.license?.sms_quota_used ?? response.data.sms_quota_used) || 0;
            const finalSmsUsed = Math.max(smsUsedCount, serverSmsUsed);
            cachedLicense = {
                valid: true,
                status: response.data.status || 'active',
                license_id: response.data.license.license_id,
                admin_email: response.data.license.admin_email,
                admin_name: response.data.license.admin_name,
                max_users: response.data.license.max_users,
                sms_quota_total: response.data.license.sms_quota_total,
                allowed_modes: response.data.license.allowed_modes || ['mode1', 'mode2', 'mode3'],
                expires_at: response.data.license.expires_at,
                global_mode_configs: response.data.global_mode_configs || [],
                last_synced_at: nowIso,
                last_successful_sync_at: nowIso,
                grace_period_active: false,
                grace_hours_remaining: exports.GRACE_PERIOD_DAYS * 24
            };
            console.log(`[PhoneHome] Verification successful for license: ${targetLicenseId} (Used: ${finalSmsUsed}/${response.data.license.sms_quota_total})`);
            if (targetLicenseKey) {
                await persistLicenseCacheToDb(cachedLicense, targetLicenseKey);
            }
        }
        else {
            // Super Admin was reached and EXPLICITLY rejected / revoked the license
            const failReason = response.data?.reason || response.data?.error || `Server responded with status ${response.status}`;
            const reportedStatus = response.data?.status || 'revoked';
            cachedLicense = {
                valid: false,
                status: reportedStatus,
                license_id: targetLicenseId,
                admin_email: response.data?.license?.admin_email || cachedLicense?.admin_email || '',
                admin_name: response.data?.license?.admin_name || cachedLicense?.admin_name || '',
                max_users: 0,
                sms_quota_total: 0,
                allowed_modes: [],
                expires_at: response.data?.license?.expires_at || cachedLicense?.expires_at || '',
                global_mode_configs: [],
                last_synced_at: new Date().toISOString(),
                last_successful_sync_at: cachedLicense?.last_successful_sync_at || '',
                grace_period_active: false,
                grace_hours_remaining: 0
            };
            console.warn(`[PhoneHome] License verification rejected by central server (${reportedStatus}): ${failReason}`);
            if (targetLicenseKey) {
                await persistLicenseCacheToDb(cachedLicense, targetLicenseKey);
            }
        }
        return cachedLicense;
    }
    catch (error) {
        // NETWORK FAILURE / SUPER ADMIN SERVER UNREACHABLE: APPLY 5-DAY GRACE PERIOD
        console.error(`[PhoneHome] Cannot reach central license server (${serverUrl}):`, error.message);
        if (cachedLicense && cachedLicense.last_successful_sync_at) {
            // Check if license is beyond its calendar expiration date
            if (cachedLicense.expires_at && new Date(cachedLicense.expires_at) < new Date()) {
                cachedLicense.valid = false;
                cachedLicense.status = 'expired';
                cachedLicense.grace_period_active = false;
                cachedLicense.grace_hours_remaining = 0;
                console.warn(`[PhoneHome] Central server unreachable, but license calendar expired on ${cachedLicense.expires_at}. Operations blocked.`);
                return cachedLicense;
            }
            const lastSyncTime = new Date(cachedLicense.last_successful_sync_at).getTime();
            const elapsedMs = Date.now() - lastSyncTime;
            if (elapsedMs <= exports.GRACE_PERIOD_MS) {
                // WITHIN 5-DAY GRACE PERIOD! ALLOW OPERATIONS
                const remainingMs = exports.GRACE_PERIOD_MS - elapsedMs;
                const remainingHours = Math.max(0, Math.floor(remainingMs / (1000 * 60 * 60)));
                const remainingDays = (remainingHours / 24).toFixed(1);
                cachedLicense.valid = true;
                cachedLicense.status = 'grace_period';
                cachedLicense.grace_period_active = true;
                cachedLicense.grace_hours_remaining = remainingHours;
                console.warn(`[PhoneHome] Central license server unreachable! 5-DAY GRACE PERIOD ACTIVE (${remainingDays} days / ${remainingHours} hours remaining). Operations continuing smoothly.`);
            }
            else {
                // 5-DAY GRACE PERIOD EXPIRED! BLOCK OPERATIONS
                cachedLicense.valid = false;
                cachedLicense.status = 'grace_expired';
                cachedLicense.grace_period_active = false;
                cachedLicense.grace_hours_remaining = 0;
                console.error(`[PhoneHome] Central license server unreachable for over 5 days (${Math.floor(elapsedMs / (1000 * 60 * 60 * 24))} days elapsed). Grace period EXPIRED! All messaging & operations BLOCKED.`);
            }
        }
        else {
            console.warn('[PhoneHome] Central server unreachable and no previous successful sync record available.');
        }
        return cachedLicense;
    }
}
async function forceSyncLicense() {
    return await performPhoneHomeCheck();
}
function getCachedLicense() {
    return cachedLicense;
}
function isModeAllowed(modeKey) {
    if (!cachedLicense)
        return true;
    if (!cachedLicense.valid)
        return false;
    const cleanMode = modeKey.toLowerCase();
    const isLicensed = cachedLicense.allowed_modes.includes(cleanMode);
    const globalConfig = cachedLicense.global_mode_configs.find(c => c.mode_key.toLowerCase() === cleanMode);
    const isGloballyActive = globalConfig !== undefined ? Boolean(globalConfig.enabled_globally) : true;
    return isLicensed && isGloballyActive;
}
