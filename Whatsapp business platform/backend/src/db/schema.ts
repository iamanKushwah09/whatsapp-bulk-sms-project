import { getDbPool, getRawSqliteInstance } from './connection';
import { configManager } from '../config/configManager';

export async function initDatabaseSchema() {
  const pool = await getDbPool();
  if (!pool) return;

  const currentConfig = configManager.getConfig();

  try {
    if (currentConfig.DB_ENGINE === 'sqlite') {
      const rawDb = getRawSqliteInstance();
      if (rawDb) {
        rawDb.exec(`
          CREATE TABLE IF NOT EXISTS system_license_cache (
            id INTEGER PRIMARY KEY DEFAULT 1,
            license_id TEXT NOT NULL,
            license_key TEXT NOT NULL,
            admin_email TEXT,
            admin_name TEXT,
            sms_quota_total INTEGER DEFAULT 0,
            sms_quota_used INTEGER DEFAULT 0,
            expires_at TEXT,
            status TEXT DEFAULT 'unverified',
            last_successful_sync_at TEXT,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
          );

          CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            status TEXT DEFAULT 'active',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
          );

          CREATE TABLE IF NOT EXISTS meta_configs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            phone_number_id TEXT NOT NULL,
            access_token TEXT NOT NULL,
            waba_id TEXT,
            sender_number TEXT,
            verified_name TEXT,
            status TEXT DEFAULT 'disconnected',
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
          );

          CREATE TABLE IF NOT EXISTS contact_groups (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
          );

          CREATE TABLE IF NOT EXISTS contacts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            group_id INTEGER,
            name TEXT,
            phone_number TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
          );

          CREATE TABLE IF NOT EXISTS campaigns (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            message_type TEXT DEFAULT 'text',
            template_name TEXT,
            total_recipients INTEGER DEFAULT 0,
            sent_count INTEGER DEFAULT 0,
            failed_count INTEGER DEFAULT 0,
            status TEXT DEFAULT 'completed',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
          );

          CREATE TABLE IF NOT EXISTS campaign_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            campaign_id INTEGER NOT NULL,
            recipient_phone TEXT NOT NULL,
            recipient_name TEXT,
            message_body TEXT,
            message_status TEXT DEFAULT 'sent',
            meta_message_id TEXT,
            error_message TEXT,
            sent_at TEXT DEFAULT CURRENT_TIMESTAMP
          );

          CREATE TABLE IF NOT EXISTS password_reset_otps (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT NOT NULL,
            otp_hash TEXT NOT NULL,
            attempts INTEGER DEFAULT 0,
            expires_at TEXT NOT NULL,
            is_used INTEGER DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
          );

          CREATE TABLE IF NOT EXISTS conversations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            phone_number_id TEXT NOT NULL,
            customer_phone TEXT NOT NULL,
            customer_name TEXT,
            last_message_preview TEXT,
            last_message_type TEXT DEFAULT 'text',
            last_message_at TEXT,
            last_customer_message_at TEXT,
            unread_count INTEGER DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(user_id, phone_number_id, customer_phone)
          );

          CREATE TABLE IF NOT EXISTS messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            conversation_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            meta_message_id TEXT,
            direction TEXT NOT NULL,
            source TEXT DEFAULT 'customer',
            message_type TEXT DEFAULT 'text',
            body TEXT,
            media_id TEXT,
            media_url TEXT,
            media_mime TEXT,
            media_filename TEXT,
            status TEXT DEFAULT 'sent',
            error_message TEXT,
            timestamp_ms INTEGER NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
          );

          CREATE TABLE IF NOT EXISTS user_licenses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL UNIQUE,
            license_id TEXT NOT NULL,
            license_key TEXT NOT NULL,
            admin_email TEXT,
            admin_name TEXT,
            sms_quota_total INTEGER DEFAULT 0,
            sms_quota_used INTEGER DEFAULT 0,
            expires_at TEXT,
            status TEXT DEFAULT 'unverified',
            last_successful_sync_at TEXT,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
          );

          CREATE INDEX IF NOT EXISTS idx_contacts_user_group ON contacts (user_id, group_id);
          CREATE INDEX IF NOT EXISTS idx_campaigns_user ON campaigns (user_id);
          CREATE INDEX IF NOT EXISTS idx_logs_campaign ON campaign_logs (campaign_id);
          CREATE INDEX IF NOT EXISTS idx_otp_email ON password_reset_otps (email, is_used);
          CREATE INDEX IF NOT EXISTS idx_conv_user_last ON conversations (user_id, last_message_at);
          CREATE INDEX IF NOT EXISTS idx_msg_conv_ts ON messages (conversation_id, timestamp_ms);
          CREATE INDEX IF NOT EXISTS idx_msg_meta_id ON messages (meta_message_id);
        `);
        console.log('[Database] SQLite schema verified and ready.');
        // Safe column migrations for existing SQLite DBs
        try { rawDb.exec('ALTER TABLE campaign_logs ADD COLUMN recipient_name TEXT'); } catch {}
        try { rawDb.exec('ALTER TABLE campaign_logs ADD COLUMN message_body TEXT'); } catch {}
        return;
      }
    }

    // MySQL Schema Fallback
    await pool.query(`
      CREATE TABLE IF NOT EXISTS system_license_cache (
        id INT PRIMARY KEY DEFAULT 1,
        license_id VARCHAR(100) NOT NULL,
        license_key TEXT NOT NULL,
        admin_email VARCHAR(255),
        admin_name VARCHAR(255),
        sms_quota_total INT DEFAULT 0,
        sms_quota_used INT DEFAULT 0,
        expires_at DATETIME NULL,
        status VARCHAR(50) DEFAULT 'unverified',
        last_successful_sync_at DATETIME NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        status ENUM('active', 'inactive') DEFAULT 'active',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS meta_configs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        phone_number_id VARCHAR(100) NOT NULL,
        access_token TEXT NOT NULL,
        waba_id VARCHAR(100) NULL,
        sender_number VARCHAR(100) NULL,
        verified_name VARCHAR(255) NULL,
        status ENUM('connected', 'disconnected') DEFAULT 'disconnected',
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS contact_groups (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        name VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS contacts (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        group_id INT NULL,
        name VARCHAR(255) NULL,
        phone_number VARCHAR(50) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_user_group (user_id, group_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS campaigns (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        name VARCHAR(255) NOT NULL,
        message_type VARCHAR(50) DEFAULT 'text',
        template_name VARCHAR(255) NULL,
        total_recipients INT DEFAULT 0,
        sent_count INT DEFAULT 0,
        failed_count INT DEFAULT 0,
        status VARCHAR(50) DEFAULT 'completed',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_user_campaigns (user_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS campaign_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        campaign_id INT NOT NULL,
        recipient_phone VARCHAR(50) NOT NULL,
        recipient_name VARCHAR(255) NULL,
        message_body TEXT NULL,
        message_status ENUM('sent', 'delivered', 'read', 'failed') DEFAULT 'sent',
        meta_message_id VARCHAR(255) NULL,
        error_message TEXT NULL,
        sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_campaign (campaign_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    try { await pool.query('ALTER TABLE campaign_logs ADD COLUMN recipient_name VARCHAR(255) NULL'); } catch {}
    try { await pool.query('ALTER TABLE campaign_logs ADD COLUMN message_body TEXT NULL'); } catch {}

    await pool.query(`
      CREATE TABLE IF NOT EXISTS password_reset_otps (
        id INT AUTO_INCREMENT PRIMARY KEY,
        email VARCHAR(255) NOT NULL,
        otp_hash VARCHAR(255) NOT NULL,
        attempts INT DEFAULT 0,
        expires_at DATETIME NOT NULL,
        is_used TINYINT(1) DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_email_used (email, is_used)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS conversations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        phone_number_id VARCHAR(100) NOT NULL,
        customer_phone VARCHAR(50) NOT NULL,
        customer_name VARCHAR(255) NULL,
        last_message_preview TEXT NULL,
        last_message_type VARCHAR(50) DEFAULT 'text',
        last_message_at DATETIME NULL,
        last_customer_message_at DATETIME NULL,
        unread_count INT DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_conv_user_phone (user_id, phone_number_id, customer_phone),
        INDEX idx_conv_user_last (user_id, last_message_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS messages (
        id INT AUTO_INCREMENT PRIMARY KEY,
        conversation_id INT NOT NULL,
        user_id INT NOT NULL,
        meta_message_id VARCHAR(255) NULL,
        direction ENUM('inbound', 'outbound') NOT NULL,
        source VARCHAR(50) DEFAULT 'customer',
        message_type VARCHAR(50) DEFAULT 'text',
        body TEXT NULL,
        media_id VARCHAR(255) NULL,
        media_url TEXT NULL,
        media_mime VARCHAR(100) NULL,
        media_filename VARCHAR(255) NULL,
        status VARCHAR(50) DEFAULT 'sent',
        error_message TEXT NULL,
        timestamp_ms BIGINT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_msg_conv_ts (conversation_id, timestamp_ms),
        INDEX idx_msg_meta_id (meta_message_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS user_licenses (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL UNIQUE,
        license_id VARCHAR(100) NOT NULL,
        license_key TEXT NOT NULL,
        admin_email VARCHAR(255),
        admin_name VARCHAR(255),
        sms_quota_total INT DEFAULT 0,
        sms_quota_used INT DEFAULT 0,
        expires_at DATETIME NULL,
        status VARCHAR(50) DEFAULT 'unverified',
        last_successful_sync_at DATETIME NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    console.log('[Database] MySQL schema verified and ready.');
  } catch (error: any) {
    console.error('[Database] Schema initialization failed:', error.message);
  }
}
