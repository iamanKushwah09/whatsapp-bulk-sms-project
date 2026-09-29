import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

let pool: mysql.Pool | null = null;
let useFallbackStorage = false;

export const fallbackDb = {
  admins: [] as any[],
  users: [] as any[],
  user_quota_history: [] as any[],
  meta_business_configs: [] as any[],
  sessions: [] as any[],
  messages_log: [] as any[],
  password_reset_otps: [] as any[],
  contact_groups: [] as any[],
  contacts: [] as any[],
  campaigns: [] as any[],
  system_license_cache: [] as any[]
};

export async function getDbPool(): Promise<mysql.Pool | null> {
  if (useFallbackStorage) return null;
  if (!pool) {
    try {
      const connectionUri = process.env.MYSQL_URL || process.env.DATABASE_URL;
      if (connectionUri) {
        console.log('[VendorDB] Connecting to MySQL using connection URI...');
        pool = mysql.createPool({
          uri: connectionUri,
          ssl: { rejectUnauthorized: false },
          waitForConnections: true,
          connectionLimit: 10,
          queueLimit: 0
        });
      } else {
        const config: any = {
          host: process.env.DB_HOST || '127.0.0.1',
          port: Number(process.env.DB_PORT) || 3306,
          user: process.env.DB_USER || 'root',
          password: process.env.DB_PASSWORD || '1234',
          database: process.env.DB_NAME || 'vendor_db',
          waitForConnections: true,
          connectionLimit: 10,
          queueLimit: 0
        };

        if (process.env.DB_SSL === 'true' || process.env.MYSQL_SSL === 'true') {
          config.ssl = { rejectUnauthorized: false };
        }

        try {
          const tempConn = await mysql.createConnection({
            host: config.host,
            port: config.port,
            user: config.user,
            password: config.password,
            ssl: config.ssl
          });
          await tempConn.query(`CREATE DATABASE IF NOT EXISTS \`${config.database}\`;`);
          await tempConn.end();
        } catch (dbCreateErr: any) {
          console.log('[VendorDB] CREATE DATABASE skipped or not permitted, continuing with configured database.');
        }

        pool = mysql.createPool(config);
      }

      // Test connectivity
      const testConn = await pool.getConnection();
      testConn.release();
      console.log('[VendorDB] Connected successfully to MySQL database.');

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
    } catch (error: any) {
      console.warn('[VendorDB] MySQL connection failed, enabling fallback memory DB:', error.message);
      useFallbackStorage = true;
      return null;
    }
  }
  return pool;
}

export function isFallback(): boolean {
  return useFallbackStorage;
}

