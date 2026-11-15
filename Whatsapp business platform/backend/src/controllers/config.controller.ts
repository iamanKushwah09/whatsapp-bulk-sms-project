import { Request, Response } from 'express';
import axios from 'axios';
import { configManager, AppConfig } from '../config/configManager';
import { getDbPool } from '../db/connection';

/**
 * GET /api/system/config
 * Return current runtime system configuration
 */
export async function getSystemConfig(req: Request, res: Response) {
  try {
    const cfg = configManager.getConfig();
    // Return config with masked sensitive fields if needed
    return res.json({
      success: true,
      config: cfg
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * PUT /api/system/config
 * Update runtime configuration and save to app-config.json
 */
export async function updateSystemConfig(req: Request, res: Response) {
  try {
    const updates: Partial<AppConfig> = req.body;
    if (!updates || typeof updates !== 'object') {
      return res.status(400).json({ success: false, error: 'Invalid configuration payload' });
    }

    // Sanitize types
    if (updates.PORT !== undefined) updates.PORT = Number(updates.PORT);
    if (updates.OFFLINE_GRACE_DAYS !== undefined) updates.OFFLINE_GRACE_DAYS = Number(updates.OFFLINE_GRACE_DAYS);
    if (updates.HEARTBEAT_INTERVAL_MINUTES !== undefined) updates.HEARTBEAT_INTERVAL_MINUTES = Number(updates.HEARTBEAT_INTERVAL_MINUTES);
    if (updates.MAX_FILE_SIZE_MB !== undefined) updates.MAX_FILE_SIZE_MB = Number(updates.MAX_FILE_SIZE_MB);
    if (updates.DEFAULT_COUNTRY_CODE !== undefined) updates.DEFAULT_COUNTRY_CODE = String(updates.DEFAULT_COUNTRY_CODE).replace('+', '').trim();

    const newConfig = configManager.updateConfig(updates);
    return res.json({
      success: true,
      message: 'Configuration updated and persisted successfully to app-config.json',
      config: newConfig
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * POST /api/system/test-db
 * Test database connectivity
 */
export async function testDatabaseConnection(req: Request, res: Response) {
  try {
    const pool = await getDbPool();
    if (!pool) {
      return res.status(500).json({ success: false, message: 'Database pool is unavailable or in memory fallback.' });
    }

    const [rows]: any = await pool.query('SELECT 1 as alive');
    return res.json({
      success: true,
      message: `Database operational (${configManager.getConfig().DB_ENGINE.toUpperCase()})`,
      details: rows
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: `Database error: ${err.message}` });
  }
}

/**
 * POST /api/system/test-super-admin
 * Ping Super Admin Licensing Server
 */
export async function testSuperAdminConnection(req: Request, res: Response) {
  try {
    const targetUrl = req.body?.url || configManager.getConfig().SUPER_ADMIN_SERVER_URL;
    const cleanUrl = targetUrl.replace(/\/+$/, '');

    const response = await axios.get(`${cleanUrl}/health`, { timeout: 8000 }).catch(async () => {
      // If /health not found, try root
      return await axios.get(`${cleanUrl}/api/licenses/validate`, { timeout: 8000 }).catch(() => null);
    });

    if (response && response.status < 500) {
      return res.json({
        success: true,
        message: `Successfully connected to Super Admin Server at ${cleanUrl}`
      });
    }

    return res.status(502).json({
      success: false,
      message: `Unable to reach Super Admin at ${cleanUrl}. Server did not respond within 8 seconds.`
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: `Connection failed: ${err.message}`
    });
  }
}

