"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.initVendorDb = initVendorDb;
const connection_1 = require("./connection");
async function initVendorDb() {
    const pool = await (0, connection_1.getDbPool)();
    if ((0, connection_1.isFallback)() || !pool) {
        console.log('[VendorDB] Running with in-memory storage fallback.');
        return;
    }
    try {
        const conn = await pool.getConnection();
        await conn.query(`
      CREATE TABLE IF NOT EXISTS admins (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        license_id_ref VARCHAR(64) NOT NULL,
        status ENUM('active','suspended') NOT NULL DEFAULT 'active',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB;
    `);
        await conn.query(`
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        admin_id INT NOT NULL,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        sms_quota_allocated INT NOT NULL DEFAULT 100,
        sms_quota_used INT NOT NULL DEFAULT 0,
        validity_days INT NOT NULL DEFAULT 30,
        expires_at DATETIME NULL,
        status ENUM('active','suspended') NOT NULL DEFAULT 'active',
        must_reset_password TINYINT(1) NOT NULL DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
      ) ENGINE=InnoDB;
    `);
        // Ensure columns exist in existing users table if already created earlier
        try {
            await conn.query('ALTER TABLE users ADD COLUMN validity_days INT NOT NULL DEFAULT 30;');
        }
        catch (e) { }
        try {
            await conn.query('ALTER TABLE users ADD COLUMN expires_at DATETIME NULL;');
        }
        catch (e) { }
        await conn.query(`
      CREATE TABLE IF NOT EXISTS user_quota_history (
        id INT AUTO_INCREMENT PRIMARY KEY,
        admin_id INT NOT NULL,
        user_id INT NOT NULL,
        user_name VARCHAR(255) NOT NULL,
        user_email VARCHAR(255) NOT NULL,
        sms_assigned INT NOT NULL,
        validity_days INT NOT NULL,
        expires_at DATETIME NOT NULL,
        previous_allocated INT NOT NULL DEFAULT 0,
        new_allocated INT NOT NULL DEFAULT 0,
        action_type ENUM('created','recharged','updated') DEFAULT 'created',
        reason TEXT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_admin_id (admin_id),
        INDEX idx_user_id (user_id),
        FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB;
    `);
        await conn.query(`
      CREATE TABLE IF NOT EXISTS sessions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        mode ENUM('mode1','mode2','mode3') NOT NULL DEFAULT 'mode1',
        provider_session_id VARCHAR(255) NOT NULL,
        phone_number VARCHAR(64) NULL,
        status ENUM('qr_pending','connected','disconnected','failed') NOT NULL DEFAULT 'qr_pending',
        qr_code LONGTEXT NULL,
        connected_at DATETIME NULL,
        last_active_at DATETIME NULL,
        failure_count INT NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB;
    `);
        await conn.query(`
      CREATE TABLE IF NOT EXISTS messages_log (
        id INT AUTO_INCREMENT PRIMARY KEY,
        session_id INT NULL,
        user_id INT NOT NULL,
        to_number VARCHAR(64) NOT NULL,
        message_type VARCHAR(32) NOT NULL DEFAULT 'text',
        status ENUM('queued','sent','delivered','failed') NOT NULL DEFAULT 'queued',
        mode_used VARCHAR(32) NOT NULL,
        error_reason TEXT NULL,
        sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB;
    `);
        // Contact Groups Table
        await conn.query(`
      CREATE TABLE IF NOT EXISTS contact_groups (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        name VARCHAR(255) NOT NULL,
        description TEXT NULL,
        color VARCHAR(32) DEFAULT '#059669',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_user_group (user_id, name),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB;
    `);
        // Contacts Table
        await conn.query(`
      CREATE TABLE IF NOT EXISTS contacts (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        group_id INT NULL,
        name VARCHAR(255) NOT NULL,
        phone_number VARCHAR(64) NOT NULL,
        email VARCHAR(255) NULL,
        custom_fields JSON NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_user_contact (user_id, phone_number),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (group_id) REFERENCES contact_groups(id) ON DELETE SET NULL
      ) ENGINE=InnoDB;
    `);
        // Bulk Campaigns History Table
        await conn.query(`
      CREATE TABLE IF NOT EXISTS campaigns (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        name VARCHAR(255) NOT NULL,
        message_type ENUM('text','photo','video','document','template') NOT NULL DEFAULT 'text',
        target_type VARCHAR(64) NOT NULL DEFAULT 'group',
        media_url LONGTEXT NULL,
        media_filename VARCHAR(255) NULL,
        caption LONGTEXT NULL,
        total_recipients INT NOT NULL DEFAULT 0,
        sent_count INT NOT NULL DEFAULT 0,
        failed_count INT NOT NULL DEFAULT 0,
        mode_used VARCHAR(32) NOT NULL,
        status ENUM('pending','processing','completed','failed','cancelled') NOT NULL DEFAULT 'completed',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB;
    `);
        // Migration: Update existing campaigns table ENUM if already created
        try {
            await conn.query(`
        ALTER TABLE campaigns 
        MODIFY COLUMN message_type ENUM('text','photo','video','document','template') NOT NULL DEFAULT 'text';
      `);
        }
        catch (migErr) { }
        // Password Reset OTPs Table
        await conn.query(`
      CREATE TABLE IF NOT EXISTS password_reset_otps (
        id INT AUTO_INCREMENT PRIMARY KEY,
        email VARCHAR(255) NOT NULL,
        user_type ENUM('admin','user') NOT NULL,
        otp_hash VARCHAR(255) NOT NULL,
        attempts INT NOT NULL DEFAULT 0,
        expires_at DATETIME NOT NULL,
        is_used TINYINT(1) NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_email_type (email, user_type)
      ) ENGINE=InnoDB;
    `);
        // Official WhatsApp Business Cloud API & Evolution Config Table
        await conn.query(`
      CREATE TABLE IF NOT EXISTS meta_business_configs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        waba_id VARCHAR(100) NULL,
        phone_number_id VARCHAR(100) NOT NULL,
        access_token TEXT NOT NULL,
        sender_number VARCHAR(50) NULL,
        verified_name VARCHAR(255) NULL,
        status ENUM('connected','disconnected') NOT NULL DEFAULT 'connected',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_user_meta (user_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB;
    `);
        // System License Cache Table (Persists across server restarts for 5-day grace period)
        await conn.query(`
      CREATE TABLE IF NOT EXISTS system_license_cache (
        id INT PRIMARY KEY DEFAULT 1,
        license_id VARCHAR(64) NOT NULL,
        license_key LONGTEXT NOT NULL,
        admin_email VARCHAR(255) NULL,
        admin_name VARCHAR(255) NULL,
        max_users INT DEFAULT 0,
        sms_quota_total INT DEFAULT 0,
        allowed_modes JSON NULL,
        expires_at DATETIME NULL,
        status VARCHAR(32) DEFAULT 'active',
        last_successful_sync_at DATETIME NOT NULL,
        global_mode_configs JSON NULL,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB;
    `);
        conn.release();
        console.log('[VendorDB] Database schema initialized successfully with license cache, contact & campaign support.');
    }
    catch (error) {
        console.error('[VendorDB] Initialization error:', error);
    }
}
