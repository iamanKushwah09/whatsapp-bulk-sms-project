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

interface CachedUserLicense {
  info: LicenseStatusInfo;
  licenseKey: string;
}

let activeLicense: LicenseStatusInfo | null = null;
const userLicenses = new Map<number, CachedUserLicense>();
let syncIntervalTimer: NodeJS.Timeout | null = null;

function rowToLicenseInfo(r: any): LicenseStatusInfo {
  return {
    valid: r.status === 'active' || r.status === 'grace_period',
    status: r.status,
    license_id: r.license_id,
    admin_email: r.admin_email || '',
    admin_name: r.admin_name || '',
    sms_quota_total: Number(r.sms_quota_total) || 0,
    sms_quota_used: Number(r.sms_quota_used) || 0,
    expires_at: r.expires_at ? new Date(r.expires_at).toISOString() : null,
    last_synced_at: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
    last_successful_sync_at: r.last_successful_sync_at ? new Date(r.last_successful_sync_at).toISOString() : new Date().toISOString(),
    grace_period_active: r.status === 'grace_period',
    grace_hours_remaining: 120
  };
}

/**
 * Persist license state to legacy single-tenant table (id = 1)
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
 * Persist a specific user's license into the multi-tenant user_licenses table and memory map.
 */
export async function saveUserLicense(userId: number, license: LicenseStatusInfo, licenseKey: string): Promise<void> {
  userLicenses.set(userId, { info: license, licenseKey });

  try {
    if (isFallback()) {
      const idx = memoryDb.user_licenses.findIndex((u) => u.user_id === userId);
      const row = { user_id: userId, ...license, license_key: licenseKey, updated_at: new Date().toISOString() };
      if (idx >= 0) memoryDb.user_licenses[idx] = row;
      else memoryDb.user_licenses.push(row);
      return;
    }

    const pool = await getDbPool();
    if (!pool) return;

    const currentConfig = configManager.getConfig();
    if (currentConfig.DB_ENGINE === 'sqlite') {
      await pool.query(
        `INSERT INTO user_licenses
         (user_id, license_id, license_key, admin_email, admin_name, sms_quota_total, sms_quota_used, expires_at, status, last_successful_sync_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(user_id) DO UPDATE SET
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
          userId,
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
        `INSERT INTO user_licenses
         (user_id, license_id, license_key, admin_email, admin_name, sms_quota_total, sms_quota_used, expires_at, status, last_successful_sync_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
          userId,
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
    console.warn(`[PhoneHome] Failed to persist user ${userId} license:`, err.message);
  }
}

/**
 * Load a single user's cached license from DB into memory.
 */
export async function loadUserLicenseFromDb(userId: number): Promise<LicenseStatusInfo | null> {
  const existing = userLicenses.get(userId);
  if (existing) return existing.info;

  try {
    if (isFallback()) {
      const rec = memoryDb.user_licenses.find((u) => u.user_id === userId);
      if (rec) {
        const info = rowToLicenseInfo(rec);
        userLicenses.set(userId, { info, licenseKey: rec.license_key || '' });
        return info;
      }
      return null;
    }

    const pool = await getDbPool();
    if (!pool) return null;

    const [rows]: any = await pool.query('SELECT * FROM user_licenses WHERE user_id = ? LIMIT 1', [userId]);
    if (rows && rows.length > 0) {
      const info = rowToLicenseInfo(rows[0]);
      userLicenses.set(userId, { info, licenseKey: rows[0].license_key || '' });
      return info;
    }
  } catch (err: any) {
    console.warn(`[PhoneHome] Failed to load license for user ${userId}:`, err.message);
  }
  return null;
}

/**
 * Load all cached user licenses + legacy license from local DB on startup
 */
export async function loadLicenseFromDb(): Promise<LicenseStatusInfo | null> {
  try {
    if (isFallback()) {
      for (const rec of memoryDb.user_licenses) {
        userLicenses.set(rec.user_id, { info: rowToLicenseInfo(rec), licenseKey: rec.license_key || '' });
      }
      const rec = memoryDb.system_license_cache?.[0];
      if (rec) {
        activeLicense = { ...rec };
        return activeLicense;
      }
      return null;
    }

    const pool = await getDbPool();
    if (!pool) return null;

    const [userRows]: any = await pool.query('SELECT * FROM user_licenses');
    if (Array.isArray(userRows)) {
      for (const r of userRows) {
        userLicenses.set(Number(r.user_id), { info: rowToLicenseInfo(r), licenseKey: r.license_key || '' });
      }
    }

    const [rows]: any = await pool.query('SELECT * FROM system_license_cache WHERE id = 1 LIMIT 1');
    if (rows && rows.length > 0) {
      const r = rows[0];
      activeLicense = rowToLicenseInfo(r);

      if (!process.env.LICENSE_ID) process.env.LICENSE_ID = r.license_id;
      if (!process.env.LICENSE_KEY && r.license_key) process.env.LICENSE_KEY = r.license_key;

      console.log(`[PhoneHome] Restored license cache from DB (${userLicenses.size} user licenses, legacy: ${r.license_id})`);
      return activeLicense;
    }
  } catch (err: any) {
    console.warn('[PhoneHome] Failed to load license cache from local DB:', err.message);
  }
  return null;
}

/**
 * Ping Super Admin Central Server to verify and sync license details (supports per-user multi-tenant & legacy)
 */
export async function performPhoneHomeCheck(
  licenseId?: string,
  licenseKey?: string,
  userId?: number
): Promise<LicenseStatusInfo | null> {
  if (userId && !userLicenses.has(userId)) {
    await loadUserLicenseFromDb(userId);
  }
  if (!userId && !activeLicense) {
    await loadLicenseFromDb();
  }

  const cachedUser = userId ? userLicenses.get(userId) : undefined;
  const currentLicInfo = cachedUser?.info || (!userId ? activeLicense : null);

  const targetLicenseId = licenseId || cachedUser?.info.license_id || (!userId ? (process.env.LICENSE_ID || activeLicense?.license_id) : undefined);
  const targetLicenseKey = licenseKey || cachedUser?.licenseKey || (!userId ? process.env.LICENSE_KEY : undefined);

  if (!targetLicenseId || !targetLicenseKey) {
    if (!userId) console.warn('[PhoneHome] No license configured. Awaiting initial activation.');
    return null;
  }

  // Count local total used SMS (scoped to userId when provided)
  let localSmsUsed = (currentLicInfo && currentLicInfo.license_id === targetLicenseId)
    ? (currentLicInfo.sms_quota_used || 0)
    : 0;

  try {
    if (isFallback()) {
      const memCampaigns = memoryDb.campaigns
        .filter((c) => !userId || c.user_id === userId)
        .reduce((acc, c) => acc + (c.sent_count || 0), 0);
      localSmsUsed = Math.max(localSmsUsed, memCampaigns);
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [rows]: any = userId
          ? await pool.query('SELECT SUM(sent_count) as total_sent FROM campaigns WHERE user_id = ?', [userId])
          : await pool.query('SELECT SUM(sent_count) as total_sent FROM campaigns');
        if (rows && rows[0]?.total_sent !== null && rows[0]?.total_sent !== undefined) {
          localSmsUsed = Math.max(localSmsUsed, Number(rows[0].total_sent) || 0);
        }

        const [logRows]: any = userId
          ? await pool.query(
              "SELECT COUNT(*) as total_logs FROM campaign_logs l INNER JOIN campaigns c ON c.id = l.campaign_id WHERE c.user_id = ? AND l.message_status = 'sent'",
              [userId]
            )
          : await pool.query("SELECT COUNT(*) as total_logs FROM campaign_logs WHERE message_status = 'sent'");
        if (logRows && logRows[0]?.total_logs !== null && logRows[0]?.total_logs !== undefined) {
          localSmsUsed = Math.max(localSmsUsed, Number(logRows[0].total_logs) || 0);
        }

        if (userId) {
          const [uRows]: any = await pool.query('SELECT license_id, sms_quota_used FROM user_licenses WHERE user_id = ?', [userId]);
          if (uRows && uRows[0]?.sms_quota_used !== null && uRows[0]?.sms_quota_used !== undefined) {
            if (!uRows[0].license_id || uRows[0].license_id === targetLicenseId) {
              localSmsUsed = Math.max(localSmsUsed, Number(uRows[0].sms_quota_used));
            }
          }
        } else {
          const [cacheRows]: any = await pool.query('SELECT license_id, sms_quota_used FROM system_license_cache WHERE id = 1');
          if (cacheRows && cacheRows[0]?.sms_quota_used !== null && cacheRows[0]?.sms_quota_used !== undefined) {
            if (!cacheRows[0].license_id || cacheRows[0].license_id === targetLicenseId) {
              localSmsUsed = Math.max(localSmsUsed, Number(cacheRows[0].sms_quota_used));
            }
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

      const updated: LicenseStatusInfo = {
        valid: true,
        status: response.data.status || 'active',
        license_id: response.data.license?.license_id || targetLicenseId,
        admin_email: response.data.license?.admin_email || currentLicInfo?.admin_email || '',
        admin_name: response.data.license?.admin_name || currentLicInfo?.admin_name || '',
        sms_quota_total: Number(response.data.license?.sms_quota_total) || 1000,
        sms_quota_used: finalSmsUsed,
        expires_at: response.data.license?.expires_at || null,
        last_synced_at: nowIso,
        last_successful_sync_at: nowIso,
        grace_period_active: false,
        grace_hours_remaining: getGracePeriodDays() * 24
      };

      console.log(`[PhoneHome] License ${updated.license_id} verified! Quota: ${updated.sms_quota_used}/${updated.sms_quota_total}`);
      if (userId) {
        await saveUserLicense(userId, updated, targetLicenseKey);
      } else {
        activeLicense = updated;
        await persistLicenseToDb(updated, targetLicenseKey);
      }
      return updated;
    } else {
      const reportedStatus = response.data?.status || 'revoked';
      console.warn(`[PhoneHome] Super Admin rejected license ${targetLicenseId}: status=${reportedStatus}`);

      const serverSmsUsed = Number(response.data?.license?.sms_quota_used ?? response.data?.sms_quota_used) || 0;
      const finalSmsUsed = Math.max(localSmsUsed, serverSmsUsed);

      const rejected: LicenseStatusInfo = {
        valid: false,
        status: reportedStatus,
        license_id: targetLicenseId,
        admin_email: response.data?.license?.admin_email || currentLicInfo?.admin_email || '',
        admin_name: response.data?.license?.admin_name || currentLicInfo?.admin_name || '',
        sms_quota_total: 0,
        sms_quota_used: finalSmsUsed,
        expires_at: response.data?.license?.expires_at || null,
        last_synced_at: new Date().toISOString(),
        last_successful_sync_at: currentLicInfo?.last_successful_sync_at || '',
        grace_period_active: false,
        grace_hours_remaining: 0
      };

      if (userId) {
        await saveUserLicense(userId, rejected, targetLicenseKey);
      } else {
        activeLicense = rejected;
        await persistLicenseToDb(rejected, targetLicenseKey);
      }
      return rejected;
    }
  } catch (error: any) {
    console.warn(`[PhoneHome] Could not connect to Super Admin (${serverUrl}): ${error.message}. Checking offline grace period...`);

    if (currentLicInfo && currentLicInfo.last_successful_sync_at) {
      if (currentLicInfo.expires_at && new Date(currentLicInfo.expires_at).getTime() < Date.now()) {
        currentLicInfo.valid = false;
        currentLicInfo.status = 'expired';
        currentLicInfo.grace_period_active = false;
        currentLicInfo.grace_hours_remaining = 0;
        return currentLicInfo;
      }

      const lastSyncTime = new Date(currentLicInfo.last_successful_sync_at).getTime();
      const elapsedMs = Date.now() - lastSyncTime;

      if (elapsedMs <= getGracePeriodMs()) {
        const remainingHours = Math.max(0, Math.floor((getGracePeriodMs() - elapsedMs) / (1000 * 60 * 60)));
        currentLicInfo.valid = true;
        currentLicInfo.status = 'grace_period';
        currentLicInfo.grace_period_active = true;
        currentLicInfo.grace_hours_remaining = remainingHours;
      } else {
        currentLicInfo.valid = false;
        currentLicInfo.status = 'grace_expired';
        currentLicInfo.grace_period_active = false;
        currentLicInfo.grace_hours_remaining = 0;
      }
    }

    return currentLicInfo;
  }
}

/**
 * Check if a user's (or legacy global) license is currently operational
 */
export function isLicenseOperational(userId?: number): { ok: boolean; reason?: string } {
  const lic = getActiveLicense(userId);
  if (!lic) {
    return { ok: false, reason: 'Account not activated. Please activate with your License Key from Super Admin.' };
  }

  if (lic.status === 'revoked') {
    return { ok: false, reason: 'License has been revoked by Super Admin.' };
  }

  if (lic.status === 'expired') {
    return { ok: false, reason: `License expired on ${lic.expires_at ? new Date(lic.expires_at).toLocaleDateString() : 'N/A'}. Please contact Super Admin to renew.` };
  }

  if (lic.status === 'grace_expired') {
    return { ok: false, reason: 'License server unreachable for more than 5 days. Grace period expired.' };
  }

  if (!lic.valid) {
    return { ok: false, reason: `License status is ${lic.status}. Operations blocked.` };
  }

  if (lic.sms_quota_total > 0 && lic.sms_quota_used >= lic.sms_quota_total) {
    return { ok: false, reason: `SMS Quota Exhausted (${lic.sms_quota_used}/${lic.sms_quota_total}). Please contact Super Admin to add more SMS credits.` };
  }

  return { ok: true };
}

/**
 * Deduct SMS quota after sending messages & immediately sync with Super Admin
 */
export async function deductSmsQuota(count: number = 1, userId?: number) {
  const cachedUser = userId ? userLicenses.get(userId) : undefined;
  const target = cachedUser?.info || activeLicense;
  if (!target) return;

  target.sms_quota_used += count;

  try {
    if (!isFallback()) {
      const pool = await getDbPool();
      if (pool) {
        if (cachedUser && userId) {
          await pool.query('UPDATE user_licenses SET sms_quota_used = ? WHERE user_id = ?', [target.sms_quota_used, userId]);
        } else {
          await pool.query('UPDATE system_license_cache SET sms_quota_used = ? WHERE id = 1', [target.sms_quota_used]);
        }
      }
    }
  } catch (err: any) {
    console.warn('[PhoneHome] Failed to update sms_quota_used in DB:', err.message);
  }

  performPhoneHomeCheck(undefined, undefined, cachedUser ? userId : undefined).catch(err => {
    console.warn('[PhoneHome] Immediate background sync error:', err.message);
  });
}

/**
 * Get active license status for a specific user (with legacy fallback)
 */
export function getActiveLicense(userId?: number): LicenseStatusInfo | null {
  if (userId && userLicenses.has(userId)) {
    return userLicenses.get(userId)!.info;
  }
  return activeLicense;
}

/**
 * Start 1-Hour Heartbeat Background Service
 */
export function startHourlyHeartbeat() {
  if (syncIntervalTimer) clearInterval(syncIntervalTimer);

  const syncAll = async () => {
    if (userLicenses.size > 0) {
      for (const uid of userLicenses.keys()) {
        await performPhoneHomeCheck(undefined, undefined, uid).catch((err) =>
          console.error(`[PhoneHome] Sync error for user ${uid}:`, err.message)
        );
      }
    } else {
      await performPhoneHomeCheck().catch((err) =>
        console.error('[PhoneHome] Sync error:', err.message)
      );
    }
  };

  setTimeout(() => { syncAll(); }, 3000);

  const ONE_HOUR_MS = 60 * 60 * 1000;
  syncIntervalTimer = setInterval(() => {
    console.log('[PhoneHome] Scheduled 1-Hour Ping to Super Admin triggered.');
    syncAll();
  }, ONE_HOUR_MS);

  console.log('[PhoneHome] Hourly heartbeat scheduler started (pings Super Admin every 60 minutes).');
}
