"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleSendFailure = handleSendFailure;
const connection_1 = require("../db/connection");
const phoneHome_service_1 = require("./phoneHome.service");
async function handleSendFailure(sessionId) {
    try {
        let sessionRow = null;
        if ((0, connection_1.isFallback)()) {
            sessionRow = connection_1.fallbackDb.sessions.find(s => s.id === sessionId);
            if (sessionRow) {
                sessionRow.failure_count = (sessionRow.failure_count || 0) + 1;
            }
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                await pool.query('UPDATE sessions SET failure_count = failure_count + 1 WHERE id = ?', [sessionId]);
                const [rows] = await pool.query('SELECT * FROM sessions WHERE id = ?', [sessionId]);
                if (rows.length > 0)
                    sessionRow = rows[0];
            }
        }
        if (!sessionRow)
            return { failoverTriggered: false };
        // If failure_count >= 3, trigger session failure and auto-failover search
        if (sessionRow.failure_count >= 3) {
            console.warn(`[Failover] Session ${sessionId} reached 3 consecutive failures. Triggering mode failover...`);
            // Update session status to failed
            if ((0, connection_1.isFallback)()) {
                sessionRow.status = 'failed';
            }
            else {
                const pool = await (0, connection_1.getDbPool)();
                if (pool) {
                    await pool.query("UPDATE sessions SET status = 'failed' WHERE id = ?", [sessionId]);
                }
            }
            // Determine next fallback mode
            const cached = (0, phoneHome_service_1.getCachedLicense)();
            if (cached && cached.global_mode_configs) {
                // Sort modes by priority ASC
                const availableModes = cached.global_mode_configs
                    .filter(m => (0, phoneHome_service_1.isModeAllowed)(m.mode_key) && m.mode_key !== sessionRow.mode)
                    .sort((a, b) => a.priority - b.priority);
                if (availableModes.length > 0) {
                    const fallbackMode = availableModes[0].mode_key;
                    console.log(`[Failover] Found active fallback mode '${fallbackMode}' for session ${sessionId}`);
                    return { failoverTriggered: true, newMode: fallbackMode };
                }
            }
            return { failoverTriggered: true };
        }
        return { failoverTriggered: false };
    }
    catch (error) {
        console.error('[Failover] Error handling session send failure:', error);
        return { failoverTriggered: false };
    }
}
