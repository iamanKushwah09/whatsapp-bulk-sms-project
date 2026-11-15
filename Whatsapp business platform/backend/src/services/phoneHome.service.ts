import axios from 'axios';
import dotenv from 'dotenv';
import { getDbPool, isFallback, memoryDb } from '../db/connection';
import { configManager } from '../config/configManager';

dotenv.config();

export const getGracePeriodDays = () => configManager.getConfig().OFFLINE_GRACE_DAYS || 5;
export const getGracePeriodMs = () => getGracePeriodDays() * 24 * 60 * 60 * 1000;

export interface LicenseStatusInfo {
  valid: boolean;
  status: string; // 'active' | 'grace_period' | 'grace_expired' | 'revoked' | 'expired' | 'unverified'
  license_id: string;
  admin_email: string;
  admin_name: string;
  sms_quota_total: number;
  sms_quota_used: number;
  expires_at: string | null;
  last_synced_at: string;
  last_successful_sync_at: string;
  grace_period_active: boolean;
  grace_hours_remaining: number;
}

let activeLicense: LicenseStatusInfo | null = null;
let syncIntervalTimer: NodeJS.Timeout | null = null;

/**
 * Persist license state to local database
 */
async function persistLicenseToDb(license: LicenseStatusInfo, licenseKey: string) {
  try {
    if (isFallback()) {
      memoryDb.system_license_cache = [{
        ...license,
        license_key: licenseKey,
        updated_at: new Date()
      }];
      return;
    }

    const pool = await getDbPool();
    if (!pool) return;

    const currentConfig = configManager.getConfig();

    if (currentConfig.DB_ENGINE === 'sqlite') {
      await pool.query(
        `INSERT INTO system_license_cache 
         (id, license_id, license_key, admin_email, admin_name, sms_quota_total, sms_quota_used, expires_at, status, last_successful_sync_at, updated_at)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(id) DO UPDATE SET
           license_id = excluded.license_id,
           license_key = excluded.license_key,
           admin_email = excluded.admin_email,
           admin_name = excluded.admin_name,
           sms_quota_total = excluded.sms_quota_total,
           sms_quota_used = excluded.sms_quota_used,
           expires_at = excluded.expires_at,
           status = excluded.status,
           last_successful_sync_at = excluded.last_successful_sync_at,
           updated_at = datetime('now')`,
        [
          license.license_id,
          licenseKey,
          license.admin_email,
          license.admin_name,
          license.sms_quota_total,
          license.sms_quota_used,
          license.expires_at || null,
          license.status,
          license.last_successful_sync_at || null
        ]
      );
    } else {
      await pool.query(
        `INSERT INTO system_license_cache 
         (id, license_id, license_key, admin_email, admin_name, sms_quota_total, sms_quota_used, expires_at, status, last_successful_sync_at)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           license_id = VALUES(license_id),
           license_key = VALUES(license_key),
           admin_email = VALUES(admin_email),
           admin_name = VALUES(admin_name),
           sms_quota_total = VALUES(sms_quota_total),
           sms_quota_used = VALUES(sms_quota_used),
           expires_at = VALUES(expires_at),
           status = VALUES(status),
           last_successful_sync_at = VALUES(last_successful_sync_at),
           updated_at = CURRENT_TIMESTAMP`,
        [
          license.license_id,
          licenseKey,
          license.admin_email,
          license.admin_name,
          license.sms_quota_total,
          license.sms_quota_used,
          license.expires_at ? new Date(license.expires_at) : null,
          license.status,
          license.last_successful_sync_at ? new Date(license.last_successful_sync_at) : null
        ]
      );
    }
  } catch (err: any) {
    console.warn('[PhoneHome] Failed to persist license to local DB cache:', err.message);
  }
}

/**
 * Load cached license state from local DB on startup
 */
export async function loadLicenseFromDb(): Promise<LicenseStatusInfo | null> {
  try {
    if (isFallback()) {
      const rec = memoryDb.system_license_cache?.[0];
      if (rec) {
        activeLicense = { ...rec };
        return activeLicense;
      }
      return null;
    }

    const pool = await getDbPool();
    if (!pool) return null;

    const [rows]: any = await pool.query('SELECT * FROM system_license_cache WHERE id = 1 LIMIT 1');
    if (rows && rows.length > 0) {
      const r = rows[0];
      activeLicense = {
        valid: r.status === 'active' || r.status === 'grace_period',
        status: r.status,
        license_id: r.license_id,
        admin_email: r.admin_email || '',
        admin_name: r.admin_name || '',
        sms_quota_total: r.sms_quota_total || 0,
        sms_quota_used: r.sms_quota_used || 0,
        expires_at: r.expires_at ? new Date(r.expires_at).toISOString() : null,
        last_synced_at: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
        last_successful_sync_at: r.last_successful_sync_at ? new Date(r.last_successful_sync_at).toISOString() : new Date().toISOString(),
        grace_period_active: r.status === 'grace_period',
        grace_hours_remaining: 120
      };

      if (!process.env.LICENSE_ID) process.env.LICENSE_ID = r.license_id;
      if (!process.env.LICENSE_KEY && r.license_key) process.env.LICENSE_KEY = r.license_key;

      console.log(`[PhoneHome] Restored license cache from local DB (License: ${r.license_id}, Last Sync: ${activeLicense.last_successful_sync_at})`);
      return activeLicense;
    }
  } catch (err: any) {
    console.warn('[PhoneHome] Failed to load license cache from local DB:', err.message);
  }
  return null;
}

/**
 * Ping Super Admin Central Server to verify and sync license details
 */
export async function performPhoneHomeCheck(licenseId?: string, licenseKey?: string): Promise<LicenseStatusInfo | null> {
  if (!activeLicense) {
    await loadLicenseFromDb();
  }

  const targetLicenseId = licenseId || process.env.LICENSE_ID || activeLicense?.license_id;
  const targetLicenseKey = licenseKey || process.env.LICENSE_KEY;

  if (!targetLicenseId || !targetLicenseKey) {
    console.warn('[PhoneHome] No license configured. Awaiting initial activation.');
    return null;
  }

  // Count local total used SMS
  let localSmsUsed = (activeLicense && activeLicense.license_id === targetLicenseId)
    ? (activeLicense.sms_quota_used || 0)
    : 0;

  try {
    if (isFallback()) {
      const memCampaigns = memoryDb.campaigns.reduce((acc, c) => acc + (c.sent_count || 0), 0);
      localSmsUsed = Math.max(localSmsUsed, memCampaigns);
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [rows]: any = await pool.query('SELECT SUM(sent_count) as total_sent FROM campaigns');
        if (rows && rows[0]?.total_sent !== null && rows[0]?.total_sent !== undefined) {
          const dbSent = Number(rows[0].total_sent) || 0;
          localSmsUsed = Math.max(localSmsUsed, dbSent);
        }
        const [logRows]: any = await pool.query("SELECT COUNT(*) as total_logs FROM campaign_logs WHERE message_status = 'sent'");
        if (logRows && logRows[0]?.total_logs !== null && logRows[0]?.total_logs !== undefined) {
          const dbLogs = Number(logRows[0].total_logs) || 0;
          localSmsUsed = Math.max(localSmsUsed, dbLogs);
        }
        const [cacheRows]: any = await pool.query('SELECT license_id, sms_quota_used FROM system_license_cache WHERE id = 1');
        if (cacheRows && cacheRows[0]?.sms_quota_used !== null && cacheRows[0]?.sms_quota_used !== undefined) {
          if (!cacheRows[0].license_id || cacheRows[0].license_id === targetLicenseId) {
            localSmsUsed = Math.max(localSmsUsed, Number(cacheRows[0].sms_quota_used));
          }
        }
      }
    }
  } catch (e: any) {
    console.warn('[PhoneHome] Failed to count total SMS sent:', e.message);
  }

  const serverUrl = configManager.getConfig().SUPER_ADMIN_SERVER_URL || 'https://whatsapp-bulk-sms-project-rt6m.vercel.app';

  try {
    console.log(`[PhoneHome] Pinging Super Admin (${serverUrl}) for license: ${targetLicenseId}...`);
    const response = await axios.post(`${serverUrl}/api/verify-license`, {
      license_id: targetLicenseId,
      license_key: targetLicenseKey,
      sms_used_count: localSmsUsed,
      active_user_count: 1
    }, {
      timeout: 8000,
      validateStatus: () => true
    });

    if (response.data && response.data.valid) {
      const nowIso = new Date().toISOString();
      const serverSmsUsed = Number(response.data.license?.sms_quota_used ?? response.data.sms_quota_used) || 0;
      const finalSmsUsed = Math.max(localSmsUsed, serverSmsUsed);

      activeLicense = {
        valid: true,
        status: response.data.status || 'active',
        license_id: response.data.license?.license_id || targetLicenseId,
        admin_email: response.data.license?.admin_email || activeLicense?.admin_email || '',
        admin_name: response.data.license?.admin_name || activeLicense?.admin_name || '',
        sms_quota_total: Number(response.data.license?.sms_quota_total) || 1000,
        sms_quota_used: finalSmsUsed,
        expires_at: response.data.license?.expires_at || null,
        last_synced_at: nowIso,
        last_successful_sync_at: nowIso,
        grace_period_active: false,
        grace_hours_remaining: getGracePeriodDays() * 24
      };

      console.log(`[PhoneHome] License verified successfully with Super Admin! Total Quota: ${activeLicense.sms_quota_total}, Used: ${activeLicense.sms_quota_used}`);
      await persistLicenseToDb(activeLicense, targetLicenseKey);
      return activeLicense;
    } else {
      // Super Admin explicitly rejected or revoked the license
      const reportedStatus = response.data?.status || 'revoked';
      console.warn(`[PhoneHome] Super Admin rejected license: status=${reportedStatus}`);

      const serverSmsUsed = Number(response.data?.license?.sms_quota_used ?? response.data?.sms_quota_used) || 0;
      const finalSmsUsed = Math.max(localSmsUsed, serverSmsUsed);

      activeLicense = {
        valid: false,
        status: reportedStatus,
        license_id: targetLicenseId,
        admin_email: response.data?.license?.admin_email || activeLicense?.admin_email || '',
        admin_name: response.data?.license?.admin_name || activeLicense?.admin_name || '',
        sms_quota_total: 0,
        sms_quota_used: finalSmsUsed,
        expires_at: response.data?.license?.expires_at || null,
        last_synced_at: new Date().toISOString(),
        last_successful_sync_at: activeLicense?.last_successful_sync_at || '',
        grace_period_active: false,
        grace_hours_remaining: 0
      };

      await persistLicenseToDb(activeLicense, targetLicenseKey);
      return activeLicense;
    }
  } catch (error: any) {
    // Super Admin Server Unreachable -> Trigger 5-Day Offline Grace Period
    console.warn(`[PhoneHome] Could not connect to Super Admin (${serverUrl}): ${error.message}. Checking offline grace period...`);

    if (activeLicense && activeLicense.last_successful_sync_at) {
      // Check if calendar expiration date has already passed
      if (activeLicense.expires_at && new Date(activeLicense.expires_at).getTime() < Date.now()) {
        activeLicense.valid = false;
        activeLicense.status = 'expired';
        activeLicense.grace_period_active = false;
        activeLicense.grace_hours_remaining = 0;
        console.warn(`[PhoneHome] License calendar expired on ${activeLicense.expires_at}. Operations locked.`);
        return activeLicense;
      }

      const lastSyncTime = new Date(activeLicense.last_successful_sync_at).getTime();
      const elapsedMs = Date.now() - lastSyncTime;

      if (elapsedMs <= getGracePeriodMs()) {
        // Within Configured Grace Period -> Operations remain active!
        const remainingMs = getGracePeriodMs() - elapsedMs;
        const remainingHours = Math.max(0, Math.floor(remainingMs / (1000 * 60 * 60)));
        const remainingDays = (remainingHours / 24).toFixed(1);

        activeLicense.valid = true;
        activeLicense.status = 'grace_period';
        activeLicense.grace_period_active = true;
        activeLicense.grace_hours_remaining = remainingHours;

        console.warn(`[PhoneHome] 5-DAY GRACE PERIOD ACTIVE: ${remainingDays} days (${remainingHours} hours) remaining. Operations continue uninterrupted.`);
      } else {
        // Beyond 5 Days without reaching Super Admin -> Lock all messaging operations!
        activeLicense.valid = false;
        activeLicense.status = 'grace_expired';
        activeLicense.grace_period_active = false;
        activeLicense.grace_hours_remaining = 0;

        console.error(`[PhoneHome] 5-DAY GRACE PERIOD EXPIRED! Cannot contact Super Admin for over 5 days. Messaging operations BLOCKED.`);
      }
    } else {
      console.warn('[PhoneHome] Super Admin unreachable and no previous sync history found.');
    }

    return activeLicense;
  }
}

/**
 * Check if the license is currently operational (either active or within 5-day grace period, not expired/revoked)
 */
export function isLicenseOperational(): { ok: boolean; reason?: string } {
  if (!activeLicense) {
    return { ok: false, reason: 'System not activated. Please provide a valid License Key from Super Admin.' };
  }

  if (activeLicense.status === 'revoked') {
    return { ok: false, reason: 'License has been revoked by Super Admin.' };
  }

  if (activeLicense.status === 'expired') {
    return { ok: false, reason: `License expired on ${activeLicense.expires_at ? new Date(activeLicense.expires_at).toLocaleDateString() : 'N/A'}. Please contact Super Admin to renew.` };
  }

  if (activeLicense.status === 'grace_expired') {
    return { ok: false, reason: 'License server unreachable for more than 5 days. Grace period expired. Please connect to Super Admin network.' };
  }

  if (!activeLicense.valid) {
    return { ok: false, reason: `License status is ${activeLicense.status}. Operations blocked.` };
  }

  // Quota check
  if (activeLicense.sms_quota_total > 0 && activeLicense.sms_quota_used >= activeLicense.sms_quota_total) {
    return { ok: false, reason: `SMS Quota Exhausted (${activeLicense.sms_quota_used}/${activeLicense.sms_quota_total}). Please contact Super Admin to add more SMS credits.` };
  }

  return { ok: true };
}

/**
 * Deduct SMS quota after sending messages & immediately sync with Super Admin
 */
export async function deductSmsQuota(count: number = 1) {
  if (!activeLicense) return;
  activeLicense.sms_quota_used += count;

  try {
    if (!isFallback()) {
      const pool = await getDbPool();
      if (pool) {
        await pool.query('UPDATE system_license_cache SET sms_quota_used = ? WHERE id = 1', [activeLicense.sms_quota_used]);
      }
    }
  } catch (err: any) {
    console.warn('[PhoneHome] Failed to update sms_quota_used in DB:', err.message);
  }

  // Real-time instantaneous sync with Super Admin
  performPhoneHomeCheck().catch(err => {
    console.warn('[PhoneHome] Immediate background sync error:', err.message);
  });
}

/**
 * Get current active license status
 */
export function getActiveLicense(): LicenseStatusInfo | null {
  return activeLicense;
}

/**
 * Start 1-Hour Heartbeat Background Service
 */
export function startHourlyHeartbeat() {
  if (syncIntervalTimer) clearInterval(syncIntervalTimer);

  // Run initial sync after 3 seconds
  setTimeout(() => {
    performPhoneHomeCheck().catch(err => console.error('[PhoneHome] Initial sync error:', err.message));
  }, 3000);

  // Repeat every 1 hour (60 * 60 * 1000 ms)
  const ONE_HOUR_MS = 60 * 60 * 1000;
  syncIntervalTimer = setInterval(() => {
    console.log('[PhoneHome] Scheduled 1-Hour Ping to Super Admin triggered.');
    performPhoneHomeCheck().catch(err => console.error('[PhoneHome] 1-hour ping error:', err.message));
  }, ONE_HOUR_MS);

  console.log('[PhoneHome] Hourly heartbeat scheduler started (pings Super Admin every 60 minutes).');
}

