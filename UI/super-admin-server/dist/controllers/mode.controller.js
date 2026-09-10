"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getModes = getModes;
exports.updateModeStatus = updateModeStatus;
const connection_1 = require("../db/connection");
async function getModes(req, res) {
    try {
        let modes = [];
        if ((0, connection_1.isFallback)()) {
            modes = connection_1.fallbackDb.mode_config;
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [rows] = await pool.query('SELECT * FROM mode_config ORDER BY priority ASC');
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
    }
    catch (error) {
        return res.status(500).json({ error: 'Failed to fetch modes' });
    }
}
async function updateModeStatus(req, res) {
    try {
        const { mode_key } = req.params;
        const { enabled_globally } = req.body;
        if (enabled_globally === undefined) {
            return res.status(400).json({ error: 'enabled_globally boolean field is required' });
        }
        const isEnabled = Boolean(enabled_globally);
        if ((0, connection_1.isFallback)()) {
            const mode = connection_1.fallbackDb.mode_config.find(m => m.mode_key === mode_key);
            if (!mode)
                return res.status(404).json({ error: 'Mode key not found' });
            mode.enabled_globally = isEnabled;
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [result] = await pool.query('UPDATE mode_config SET enabled_globally = ? WHERE mode_key = ?', [isEnabled ? 1 : 0, mode_key]);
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
    }
    catch (error) {
        return res.status(500).json({ error: 'Failed to update mode config' });
    }
}
