import { Request, Response } from 'express';
import { getDbPool, isFallback, fallbackDb } from '../db/connection';

export async function getModes(req: Request, res: Response) {
  try {
    let modes: any[] = [];
    if (isFallback()) {
      modes = fallbackDb.mode_config;
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [rows]: any = await pool.query('SELECT * FROM mode_config ORDER BY priority ASC');
        modes = rows;
      }
    }
    return res.json({
      modes: modes.map(m => ({
        mode_key: m.mode_key,
        display_name: m.display_name,
        enabled_globally: Boolean(m.enabled_globally),
        priority: m.priority
      }))
    });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to fetch modes' });
  }
}

export async function updateModeStatus(req: Request, res: Response) {
  try {
    const { mode_key } = req.params;
    const { enabled_globally } = req.body;

    if (enabled_globally === undefined) {
      return res.status(400).json({ error: 'enabled_globally boolean field is required' });
    }

    const isEnabled = Boolean(enabled_globally);

    if (isFallback()) {
      const mode = fallbackDb.mode_config.find(m => m.mode_key === mode_key);
      if (!mode) return res.status(404).json({ error: 'Mode key not found' });
      mode.enabled_globally = isEnabled;
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [result]: any = await pool.query(
          'UPDATE mode_config SET enabled_globally = ? WHERE mode_key = ?',
          [isEnabled ? 1 : 0, mode_key]
        );
        if (result.affectedRows === 0) {
          return res.status(404).json({ error: 'Mode key not found' });
        }
      }
    }

    return res.json({
      message: `Global mode ${mode_key} updated`,
      mode_key,
      enabled_globally: isEnabled
    });
  } catch (error: any) {
    return res.status(500).json({ error: 'Failed to update mode config' });
  }
}
