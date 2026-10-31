import mysql, { Pool } from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

let pool: Pool | null = null;
let fallbackActive = false;

// In-Memory Fallback Store if MySQL is not available yet
export const memoryDb = {
  system_license_cache: [] as any[],
  users: [] as any[],
  meta_configs: [] as any[],
  contact_groups: [] as any[],
  contacts: [] as any[],
  campaigns: [] as any[],
  campaign_logs: [] as any[]
};

export async function getDbPool(): Promise<Pool | null> {
  if (pool) return pool;

  const candidatePasswords = [
    process.env.DB_PASSWORD || '',
    '1234',
    'root',
    ''
  ].filter((v, i, a) => a.indexOf(v) === i);

  for (const pass of candidatePasswords) {
    try {
      const config = {
        host: process.env.DB_HOST || 'localhost',
        port: Number(process.env.DB_PORT) || 3306,
        user: process.env.DB_USER || 'root',
        password: pass,
        database: process.env.DB_NAME || 'wa_cloud_standalone',
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0
      };

      // Ensure database exists
      try {
        const initConnection = await mysql.createConnection({
          host: config.host,
          port: config.port,
          user: config.user,
          password: config.password
        });
        await initConnection.query(`CREATE DATABASE IF NOT EXISTS \`${config.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
        await initConnection.end();
      } catch (e: any) {}

      const candidatePool = mysql.createPool(config);
      const conn = await candidatePool.getConnection();
      conn.release();

      pool = candidatePool;
      fallbackActive = false;
      console.log(`[Database] Connected successfully to MySQL database: ${config.database} (user: ${config.user})`);
      return pool;
    } catch (err: any) {
      // Try next password
    }
  }

  console.warn(`[Database] MySQL connection failed on all password attempts. Activating In-Memory Fallback Storage mode.`);
  fallbackActive = true;
  pool = null;
  return null;
}

export function isFallback(): boolean {
  return fallbackActive;
}

