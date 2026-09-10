"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.performPhoneHomeCheck = performPhoneHomeCheck;
exports.forceSyncLicense = forceSyncLicense;
exports.getCachedLicense = getCachedLicense;
exports.isModeAllowed = isModeAllowed;
const axios_1 = __importDefault(require("axios"));
const dotenv_1 = __importDefault(require("dotenv"));
const connection_1 = require("../db/connection");
dotenv_1.default.config();
let cachedLicense = null;
async function performPhoneHomeCheck(licenseId, licenseKey) {
    try {
        const targetLicenseId = licenseId || process.env.LICENSE_ID;
        const targetLicenseKey = licenseKey || process.env.LICENSE_KEY;
        if (!targetLicenseId || !targetLicenseKey) {
            console.warn('[PhoneHome] LICENSE_ID or LICENSE_KEY missing in environment / parameters.');
            return null;
        }
        // Count local active users and used SMS
        let activeUserCount = 0;
        let smsUsedCount = 0;
        if ((0, connection_1.isFallback)()) {
            activeUserCount = connection_1.fallbackDb.users.filter(u => u.status === 'active').length;
            smsUsedCount = connection_1.fallbackDb.users.reduce((acc, u) => acc + (u.sms_quota_used || 0), 0);
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [uRows] = await pool.query("SELECT COUNT(*) as count FROM users WHERE status = 'active'");
                activeUserCount = uRows[0]?.count || 0;
                const [sRows] = await pool.query('SELECT SUM(sms_quota_used) as total FROM users');
                smsUsedCount = sRows[0]?.total || 0;
            }
        }
        const serverUrl = process.env.SUPER_ADMIN_SERVER_URL || 'http://localhost:4001';
        const response = await axios_1.default.post(`${serverUrl}/api/verify-license`, {
            license_id: targetLicenseId,
            license_key: targetLicenseKey,
            sms_used_count: smsUsedCount,
            active_user_count: activeUserCount
        }, {
            timeout: 6000,
            validateStatus: () => true
        });
        if (response.data && response.data.valid) {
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
                last_synced_at: new Date().toISOString()
            };
            console.log(`[PhoneHome] Verification successful for license: ${targetLicenseId}`);
        }
        else {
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
                last_synced_at: new Date().toISOString()
            };
            console.warn(`[PhoneHome] License verification failed (${reportedStatus}): ${failReason}`);
        }
        return cachedLicense;
    }
    catch (error) {
        console.error('[PhoneHome] Failed to communicate with central license server:', error.message);
        if (cachedLicense) {
            console.log('[PhoneHome] Using cached license state from previous successful check.');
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
