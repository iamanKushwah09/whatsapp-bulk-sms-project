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
exports.fallbackDb = {
    admins: [],
    users: [],
    user_quota_history: [],
    meta_business_configs: [],
    sessions: [],
    messages_log: [],
    password_reset_otps: [],
    contact_groups: [],
    contacts: [],
    campaigns: []
};
async function getDbPool() {
    if (useFallbackStorage)
        return null;
    if (!pool) {
        try {
            const config = {
                host: process.env.DB_HOST || '127.0.0.1',
                port: Number(process.env.DB_PORT) || 3306,
                user: process.env.DB_USER || 'root',
                password: process.env.DB_PASSWORD || '1234',
                database: process.env.DB_NAME || 'vendor_db',
                waitForConnections: true,
                connectionLimit: 10,
                queueLimit: 0
            };
            const tempConn = await promise_1.default.createConnection({
                host: config.host,
                port: config.port,
                user: config.user,
                password: config.password
            });
            await tempConn.query(`CREATE DATABASE IF NOT EXISTS \`${config.database}\`;`);
            await tempConn.end();
            pool = promise_1.default.createPool(config);
            // Initialize password_reset_otps table if not exists
            await pool.query(`
        CREATE TABLE IF NOT EXISTS password_reset_otps (
          id INT AUTO_INCREMENT PRIMARY KEY,
          email VARCHAR(255) NOT NULL,
          user_type ENUM('admin', 'user') NOT NULL,
          otp_hash VARCHAR(255) NOT NULL,
          attempts INT DEFAULT 0,
          expires_at DATETIME NOT NULL,
          is_used BOOLEAN DEFAULT FALSE,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_email_type (email, user_type)
        );
      `);
        }
        catch (error) {
            console.warn('[VendorDB] MySQL connection failed, enabling fallback memory DB:', error.message);
            useFallbackStorage = true;
            return null;
        }
    }
    return pool;
}
function isFallback() {
    return useFallbackStorage;
}
