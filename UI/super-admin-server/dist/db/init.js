"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.initDb = initDb;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const connection_1 = require("./connection");
async function initDb() {
    const pool = await (0, connection_1.getDbPool)();
    if ((0, connection_1.isFallback)() || !pool) {
        console.log('[SuperAdminDB] Running with in-memory storage fallback.');
        // Seed default super admin in fallback if empty
        if (connection_1.fallbackDb.super_admins.length === 0) {
            const defaultHash = await bcryptjs_1.default.hash('Admin@123456', 10);
            connection_1.fallbackDb.super_admins.push({
                id: 1,
                name: 'Logic First Super Admin',
                email: 'admin@logicfirst.com',
                password_hash: defaultHash,
                created_at: new Date().toISOString()
            });
        }
        return;
    }
    try {
        const conn = await pool.getConnection();
        await conn.query(`
      CREATE TABLE IF NOT EXISTS super_admins (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB;
    `);
        await conn.query(`
      CREATE TABLE IF NOT EXISTS licenses (
        id INT AUTO_INCREMENT PRIMARY KEY,
        license_id VARCHAR(64) NOT NULL UNIQUE,
        admin_email VARCHAR(255) NOT NULL,
        admin_name VARCHAR(255) NOT NULL,
        max_users INT NOT NULL DEFAULT 5,
        sms_quota_total INT NOT NULL DEFAULT 1000,
        allowed_modes JSON NOT NULL,
        issued_at DATETIME NOT NULL,
        expires_at DATETIME NOT NULL,
        status ENUM('active','revoked','expired') NOT NULL DEFAULT 'active',
        license_token TEXT NOT NULL,
        last_checked_at DATETIME NULL,
        last_reported_sms_used INT DEFAULT 0,
        last_reported_active_users INT DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB;
    `);
        await conn.query(`
      CREATE TABLE IF NOT EXISTS license_quota_history (
        id INT AUTO_INCREMENT PRIMARY KEY,
        license_id VARCHAR(64) NOT NULL,
        admin_email VARCHAR(255) NOT NULL,
        admin_name VARCHAR(255) NOT NULL,
        sms_assigned INT NOT NULL,
        total_quota_after INT NOT NULL,
        validity_days INT NOT NULL,
        expires_at DATETIME NOT NULL,
        action_type ENUM('issued','renewed','quota_added','updated') DEFAULT 'issued',
        notes TEXT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_license_id (license_id),
        INDEX idx_admin_email (admin_email)
      ) ENGINE=InnoDB;
    `);
        await conn.query(`
      CREATE TABLE IF NOT EXISTS mode_config (
        mode_key VARCHAR(64) PRIMARY KEY,
        display_name VARCHAR(255) NOT NULL,
        enabled_globally TINYINT(1) NOT NULL DEFAULT 1,
        priority INT NOT NULL DEFAULT 1
      ) ENGINE=InnoDB;
    `);
        await conn.query(`
      CREATE TABLE IF NOT EXISTS password_reset_otps (
        id INT AUTO_INCREMENT PRIMARY KEY,
        email VARCHAR(255) NOT NULL,
        user_type VARCHAR(50) DEFAULT 'super_admin',
        otp_hash VARCHAR(255) NOT NULL,
        attempts INT DEFAULT 0,
        expires_at DATETIME NOT NULL,
        is_used TINYINT(1) DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_email_type (email, user_type)
      ) ENGINE=InnoDB;
    `);
        // Seed default modes if table empty
        const [modes] = await conn.query('SELECT COUNT(*) as count FROM mode_config');
        if (modes[0].count === 0) {
            await conn.query(`
        INSERT INTO mode_config (mode_key, display_name, enabled_globally, priority) VALUES
        ('mode1', 'Sending Mode 1', 1, 1),
        ('mode2', 'Sending Mode 2', 1, 2),
        ('mode3', 'Sending Mode 3 (Business API)', 1, 3);
      `);
        }
        // Seed default Super Admin account if table empty
        const [admins] = await conn.query('SELECT COUNT(*) as count FROM super_admins');
        if (admins[0].count === 0) {
            const hash = await bcryptjs_1.default.hash('Admin@123456', 10);
            await conn.query('INSERT INTO super_admins (name, email, password_hash) VALUES (?, ?, ?)', ['Logic First Super Admin', 'admin@logicfirst.com', hash]);
            console.log('[SuperAdminDB] Created default Super Admin: admin@logicfirst.com / Admin@123456');
        }
        conn.release();
        console.log('[SuperAdminDB] Database initialized successfully.');
    }
    catch (error) {
        console.error('[SuperAdminDB] Error initializing DB:', error);
    }
}
