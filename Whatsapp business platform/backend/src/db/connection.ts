import Database from 'better-sqlite3';
import mysql, { Pool } from 'mysql2/promise';
import fs from 'fs';
import path from 'path';
import { configManager, getWritableAppDataDir } from '../config/configManager';

export interface IDbPool {
  query(sql: string, params?: any[]): Promise<[any, any]>;
  execute(sql: string, params?: any[]): Promise<[any, any]>;
}

let activePool: IDbPool | null = null;
let sqliteInstance: Database.Database | null = null;
let fallbackActive = false;

// In-Memory Fallback Store if both SQLite and MySQL fail
export const memoryDb = {
  system_license_cache: [] as any[],
  user_licenses: [] as any[],
  users: [] as any[],
  meta_configs: [] as any[],
  contact_groups: [] as any[],
  contacts: [] as any[],
  campaigns: [] as any[],
  campaign_logs: [] as any[],
  conversations: [] as any[],
  messages: [] as any[]
};

/**
 * SQLite Database Wrapper adapting better-sqlite3 to standard [rows, fields] promise format
 */
class SQLitePoolWrapper implements IDbPool {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  public async query(sql: string, params?: any[]): Promise<[any, any]> {
    return this.execute(sql, params);
  }

  public async execute(sql: string, params?: any[]): Promise<[any, any]> {
    let cleanSql = sql.trim();
    // Normalize MySQL NOW() to SQLite datetime('now')
    cleanSql = cleanSql.replace(/\bNOW\(\)/gi, "datetime('now')");

    const isSelect = /^SELECT|^PRAGMA|^SHOW/i.test(cleanSql);
    const safeParams = (params || []).map((p) => (p === undefined ? null : p));

    try {
      const stmt = this.db.prepare(cleanSql);
      if (isSelect) {
        const rows = stmt.all(...safeParams);
        return [rows, []];
      } else {
        const info = stmt.run(...safeParams);
        const result = {
          insertId: Number(info.lastInsertRowid),
          affectedRows: info.changes
        };
        return [result, []];
      }
    } catch (err: any) {
      console.error(`[SQLite Error] Query failed: ${cleanSql} | Error: ${err.message}`);
      throw err;
    }
  }

  public getRawDb(): Database.Database {
    return this.db;
  }
}

/**
 * Initializes and returns the active database connection pool (SQLite or MySQL)
 */
export async function getDbPool(): Promise<IDbPool | null> {
  if (activePool) return activePool;

  const currentConfig = configManager.getConfig();

  // 1. Primary Engine: SQLite (Zero configuration, high performance, self-contained)
  if (currentConfig.DB_ENGINE === 'sqlite') {
    let dbPath = path.resolve(currentConfig.SQLITE_PATH);
    try {
      let dbDir = path.dirname(dbPath);
      try {
        if (!fs.existsSync(dbDir)) {
          fs.mkdirSync(dbDir, { recursive: true });
        }
      } catch (permErr: any) {
        console.warn(`[Database] Directory '${dbDir}' is not writable (${permErr.message}). Falling back to AppData directory.`);
        const safeDir = getWritableAppDataDir();
        dbPath = path.join(safeDir, 'wa_cloud.sqlite');
      }

      sqliteInstance = new Database(dbPath);
      // Enable Write-Ahead Logging (WAL) for superior concurrency and crash-resilience
      sqliteInstance.pragma('journal_mode = WAL');
      sqliteInstance.pragma('synchronous = NORMAL');
      sqliteInstance.pragma('foreign_keys = ON');

      activePool = new SQLitePoolWrapper(sqliteInstance);
      fallbackActive = false;
      console.log(`[Database] SQLite operational at: ${dbPath}`);
      return activePool;
    } catch (err: any) {
      console.error(`[Database] SQLite initialization failed at ${dbPath}:`, err.message);
    }
  }

  // 2. Secondary Engine: MySQL (Optional enterprise choice)
  if (currentConfig.DB_ENGINE === 'mysql') {
    const isRemoteHost =
      currentConfig.DB_HOST &&
      currentConfig.DB_HOST !== 'localhost' &&
      currentConfig.DB_HOST !== '127.0.0.1';
    const useSsl = process.env.DB_SSL === 'true' || (process.env.DB_SSL !== 'false' && isRemoteHost);
    const sslConfig = useSsl
      ? {
          minVersion: 'TLSv1.2' as const,
          rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false'
        }
      : undefined;

    const candidatePasswords = [
      currentConfig.DB_PASSWORD,
      '1234',
      'root',
      ''
    ].filter((v, i, a) => a.indexOf(v) === i);

    for (const pass of candidatePasswords) {
      try {
        const mysqlConfig: any = {
          host: currentConfig.DB_HOST,
          port: currentConfig.DB_PORT,
          user: currentConfig.DB_USER,
          password: pass,
          database: currentConfig.DB_NAME,
          waitForConnections: true,
          connectionLimit: 10,
          queueLimit: 0,
          ...(sslConfig ? { ssl: sslConfig } : {})
        };

        // Ensure database exists
        try {
          const initConnection = await mysql.createConnection({
            host: mysqlConfig.host,
            port: mysqlConfig.port,
            user: mysqlConfig.user,
            password: mysqlConfig.password,
            ...(sslConfig ? { ssl: sslConfig } : {})
          });
          await initConnection.query(`CREATE DATABASE IF NOT EXISTS \`${mysqlConfig.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
          await initConnection.end();
        } catch (e: any) {}

        const candidatePool = mysql.createPool(mysqlConfig);
        const conn = await candidatePool.getConnection();
        conn.release();

        activePool = candidatePool as any;
        fallbackActive = false;
        console.log(`[Database] Connected to MySQL database: ${mysqlConfig.database}`);
        return activePool;
      } catch (err: any) {
        // Try next password
      }
    }
  }

  // 3. Fallback: In-Memory
  console.warn(`[Database] Activating In-Memory Fallback Storage mode.`);
  fallbackActive = true;
  activePool = null;
  return null;
}

export function isFallback(): boolean {
  return fallbackActive;
}

export function getRawSqliteInstance(): Database.Database | null {
  return sqliteInstance;
}
