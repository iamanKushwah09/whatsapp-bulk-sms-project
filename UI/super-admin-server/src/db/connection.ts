import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

let pool: mysql.Pool | null = null;
let useFallbackStorage = false;

// Fallback in-memory store if MySQL server is unavailable during testing
export const fallbackDb = {
  super_admins: [] as any[],
  licenses: [] as any[],
  license_quota_history: [] as any[],
  password_reset_otps: [] as any[],
  mode_config: [
    { mode_key: 'mode1', display_name: 'Engine Mode 1', enabled_globally: true, priority: 1 },
    { mode_key: 'mode2', display_name: 'Engine Mode 2', enabled_globally: true, priority: 2 }
  ]
};

export async function getDbPool(): Promise<mysql.Pool | null> {
  if (useFallbackStorage) return null;
  if (!pool) {
    try {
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

      // Create database if not exists using connection without db specified
      const tempConn = await mysql.createConnection({
        host: config.host,
        port: config.port,
        user: config.user,
        password: config.password
      });
      await tempConn.query(`CREATE DATABASE IF NOT EXISTS \`${config.database}\`;`);
      await tempConn.end();

      pool = mysql.createPool(config);
    } catch (error: any) {
      console.warn('MySQL connection failed, enabling fallback memory DB:', error.message);
      useFallbackStorage = true;
      return null;
    }
  }
  return pool;
}

export function isFallback(): boolean {
  return useFallbackStorage;
}
