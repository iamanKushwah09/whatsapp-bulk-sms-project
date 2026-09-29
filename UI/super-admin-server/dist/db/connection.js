"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.fallbackDb = void 0;
exports.getDbPool = getDbPool;
exports.isFallback = isFallback;
const promise_1 = __importDefault(require("mysql2/promise"));
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
let pool = null;
let useFallbackStorage = false;
// Fallback in-memory store if MySQL server is unavailable during testing
exports.fallbackDb = {
    super_admins: [],
    licenses: [],
    license_quota_history: [],
    password_reset_otps: [],
    mode_config: [
        { mode_key: 'mode1', display_name: 'Sending Mode 1', enabled_globally: true, priority: 1 },
        { mode_key: 'mode2', display_name: 'Sending Mode 2', enabled_globally: true, priority: 2 }
    ]
};
async function getDbPool() {
    if (useFallbackStorage)
        return null;
    if (!pool) {
        try {
            const connectionUri = process.env.MYSQL_URL || process.env.DATABASE_URL;
            if (connectionUri) {
                console.log('[SuperAdminDB] Connecting to MySQL using connection URI...');
                pool = promise_1.default.createPool({
                    uri: connectionUri,
                    ssl: { rejectUnauthorized: false },
                    waitForConnections: true,
                    connectionLimit: 10,
                    queueLimit: 0
                });
            }
            else {
                const config = {
                    host: process.env.DB_HOST || '127.0.0.1',
                    port: Number(process.env.DB_PORT) || 3306,
                    user: process.env.DB_USER || 'root',
                    password: process.env.DB_PASSWORD || '',
                    database: process.env.DB_NAME || 'super_admin_db',
                    waitForConnections: true,
                    connectionLimit: 10,
                    queueLimit: 0
                };
                if (process.env.DB_SSL === 'true' || process.env.MYSQL_SSL === 'true') {
                    config.ssl = { rejectUnauthorized: false };
                }
                try {
                    const tempConn = await promise_1.default.createConnection({
                        host: config.host,
                        port: config.port,
                        user: config.user,
                        password: config.password,
                        ssl: config.ssl
                    });
                    await tempConn.query(`CREATE DATABASE IF NOT EXISTS \`${config.database}\`;`);
                    await tempConn.end();
                }
                catch (dbCreateErr) {
                    console.log('[SuperAdminDB] CREATE DATABASE skipped or not permitted, continuing with configured database.');
                }
                pool = promise_1.default.createPool(config);
            }
            // Test connectivity
            const testConn = await pool.getConnection();
            testConn.release();
            console.log('[SuperAdminDB] Connected successfully to MySQL database.');
        }
        catch (error) {
            console.warn('[SuperAdminDB] MySQL connection failed, enabling fallback memory DB:', error.message);
            useFallbackStorage = true;
            return null;
        }
    }
    return pool;
}
function isFallback() {
    return useFallbackStorage;
}
