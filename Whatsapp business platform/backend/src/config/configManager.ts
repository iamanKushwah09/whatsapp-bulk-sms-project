import fs from 'fs';
import path from 'path';
import os from 'os';
import dotenv from 'dotenv';

dotenv.config();

export interface AppConfig {
  PORT: number;
  HOST: string;
  SUPER_ADMIN_SERVER_URL: string;
  DB_ENGINE: 'sqlite' | 'mysql';
  SQLITE_PATH: string;
  DB_HOST: string;
  DB_PORT: number;
  DB_USER: string;
  DB_PASSWORD: string;
  DB_NAME: string;
  CORS_ORIGIN: string;
  JWT_SECRET: string;
  OFFLINE_GRACE_DAYS: number;
  HEARTBEAT_INTERVAL_MINUTES: number;
  WA_BUSINESS_URL: string;
  WA_BUSINESS_VERSION: string;
  WEBHOOK_VERIFY_TOKEN: string;
  META_APP_ID?: string;
  META_APP_SECRET?: string;
  META_CONFIG_ID?: string;
  DEFAULT_COUNTRY_CODE: string;
  AUTO_PREFIX_COUNTRY_CODE: boolean;
  MAX_FILE_SIZE_MB: number;
  ALLOW_ERP_WITHOUT_AUTH: boolean;
  DEFAULT_TEMPLATE?: string;
  SMTP_HOST: string;
  SMTP_PORT: number;
  SMTP_USER: string;
  SMTP_PASS: string;
  SMTP_FROM: string;
  AUTO_OPEN_BROWSER: boolean;
}

/**
 * Returns a guaranteed writable directory for SQLite database and state files.
 * Handles Windows Program Files (x86) permissions gracefully by falling back to AppData.
 */
export function getWritableAppDataDir(): string {
  // 1. Check if current directory has a writable 'data' folder (e.g. portable / local dev mode)
  try {
    const localData = path.resolve(process.cwd(), 'data');
    if (!fs.existsSync(localData)) {
      fs.mkdirSync(localData, { recursive: true });
    }
    // Test write permission
    const testFile = path.join(localData, `.test_write_${Date.now()}`);
    fs.writeFileSync(testFile, 'ok');
    fs.unlinkSync(testFile);
    return localData;
  } catch (err) {
    // Current directory is read-only (e.g. Program Files / Program Files (x86))
  }

  // 2. Windows Standard: Use APPDATA or LOCALAPPDATA
  const appDataRoot =
    process.env.APPDATA ||
    process.env.LOCALAPPDATA ||
    (process.env.USERPROFILE ? path.join(process.env.USERPROFILE, 'AppData', 'Roaming') : null) ||
    os.homedir();

  const targetDir = path.join(appDataRoot, 'WhatsAppBusinessStation', 'data');
  try {
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
    return targetDir;
  } catch (err) {
    // 3. Ultimate Fallback to OS temp directory
    const tempDir = path.join(os.tmpdir(), 'WhatsAppBusinessStation', 'data');
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }
    return tempDir;
  }
}

const WRITABLE_DATA_DIR = getWritableAppDataDir();
const DEFAULT_SQLITE_PATH = path.join(WRITABLE_DATA_DIR, 'wa_cloud.sqlite');

function resolveConfigFilePath(): string {
  // Check if app-config.json exists next to executable/working directory
  const localConfig = path.resolve(process.cwd(), 'app-config.json');
  if (fs.existsSync(localConfig)) {
    return localConfig;
  }

  // Check AppData parent directory
  const appDataConfig = path.join(path.dirname(WRITABLE_DATA_DIR), 'app-config.json');
  if (fs.existsSync(appDataConfig)) {
    return appDataConfig;
  }

  // Default to localConfig if writable, otherwise appDataConfig
  try {
    fs.writeFileSync(localConfig, '{}');
    fs.unlinkSync(localConfig);
    return localConfig;
  } catch {
    return appDataConfig;
  }
}

const ACTIVE_CONFIG_FILE_PATH = resolveConfigFilePath();

const DEFAULT_CONFIG: AppConfig = {
  PORT: Number(process.env.PORT) || 7050,
  HOST: '0.0.0.0',
  SUPER_ADMIN_SERVER_URL: process.env.SUPER_ADMIN_SERVER_URL || 'https://whatsapp-bulk-sms-project-rt6m.vercel.app',
  DB_ENGINE: 'sqlite',
  SQLITE_PATH: DEFAULT_SQLITE_PATH,
  DB_HOST: process.env.DB_HOST || 'localhost',
  DB_PORT: Number(process.env.DB_PORT) || 3306,
  DB_USER: process.env.DB_USER || 'root',
  DB_PASSWORD: process.env.DB_PASSWORD || '',
  DB_NAME: process.env.DB_NAME || 'wa_cloud_standalone',
  CORS_ORIGIN: '*',
  JWT_SECRET: process.env.JWT_SECRET || 'wa_cloud_standalone_super_secure_jwt_key_2026',
  OFFLINE_GRACE_DAYS: 5,
  HEARTBEAT_INTERVAL_MINUTES: 60,
  WA_BUSINESS_URL: process.env.WA_BUSINESS_URL || 'https://graph.facebook.com',
  WA_BUSINESS_VERSION: process.env.WA_BUSINESS_VERSION || 'v21.0',
  WEBHOOK_VERIFY_TOKEN: process.env.WEBHOOK_VERIFY_TOKEN || 'wa_cloud_webhook_verify_token_2026',
  META_APP_ID: process.env.META_APP_ID || '',
  META_APP_SECRET: process.env.META_APP_SECRET || '',
  META_CONFIG_ID: process.env.META_CONFIG_ID || '',
  DEFAULT_COUNTRY_CODE: '91',
  AUTO_PREFIX_COUNTRY_CODE: true,
  MAX_FILE_SIZE_MB: 50,
  ALLOW_ERP_WITHOUT_AUTH: true,
  SMTP_HOST: process.env.SMTP_HOST || 'smtp.gmail.com',
  SMTP_PORT: Number(process.env.SMTP_PORT) || 587,
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  SMTP_FROM: process.env.SMTP_FROM || 'WhatsApp Business SMS <no-reply@yourdomain.com>',
  AUTO_OPEN_BROWSER: false
};

class ConfigManager {
  private config: AppConfig;
  private configFilePath: string;

  constructor() {
    this.configFilePath = ACTIVE_CONFIG_FILE_PATH;
    this.config = this.loadConfig();
  }

  private loadConfig(): AppConfig {
    try {
      if (fs.existsSync(this.configFilePath)) {
        const raw = fs.readFileSync(this.configFilePath, 'utf-8');
        const parsed = JSON.parse(raw);
        console.log(`[ConfigManager] Loaded configuration from ${this.configFilePath}`);
        const loaded = { ...DEFAULT_CONFIG, ...parsed };

        // Environment variables take precedence for cloud/container deployments (Render, Docker, etc.)
        if (process.env.PORT) loaded.PORT = Number(process.env.PORT);
        if (process.env.DB_ENGINE === 'mysql' || process.env.DB_ENGINE === 'sqlite') {
          loaded.DB_ENGINE = process.env.DB_ENGINE;
        }
        if (process.env.DB_HOST) loaded.DB_HOST = process.env.DB_HOST;
        if (process.env.DB_PORT) loaded.DB_PORT = Number(process.env.DB_PORT);
        if (process.env.DB_USER) loaded.DB_USER = process.env.DB_USER;
        if (process.env.DB_PASSWORD !== undefined) loaded.DB_PASSWORD = process.env.DB_PASSWORD;
        if (process.env.DB_NAME) loaded.DB_NAME = process.env.DB_NAME;
        if (process.env.JWT_SECRET) loaded.JWT_SECRET = process.env.JWT_SECRET;
        if (process.env.META_APP_ID) loaded.META_APP_ID = process.env.META_APP_ID;
        if (process.env.META_APP_SECRET) loaded.META_APP_SECRET = process.env.META_APP_SECRET;
        if (process.env.META_CONFIG_ID) loaded.META_CONFIG_ID = process.env.META_CONFIG_ID;
        if (process.env.WEBHOOK_VERIFY_TOKEN) loaded.WEBHOOK_VERIFY_TOKEN = process.env.WEBHOOK_VERIFY_TOKEN;
        if (process.env.CORS_ORIGIN) loaded.CORS_ORIGIN = process.env.CORS_ORIGIN;
        if (process.env.SUPER_ADMIN_SERVER_URL) loaded.SUPER_ADMIN_SERVER_URL = process.env.SUPER_ADMIN_SERVER_URL;

        // Validate that loaded SQLite path is writable; if not, use safe AppData path
        try {
          const dir = path.dirname(path.resolve(loaded.SQLITE_PATH));
          if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
          const testFile = path.join(dir, `.test_write_${Date.now()}`);
          fs.writeFileSync(testFile, 'ok');
          fs.unlinkSync(testFile);
        } catch {
          console.warn(`[ConfigManager] Configured SQLite path '${loaded.SQLITE_PATH}' is not writable. Switching to safe AppData path: ${DEFAULT_SQLITE_PATH}`);
          loaded.SQLITE_PATH = DEFAULT_SQLITE_PATH;
        }

        return loaded;
      }
    } catch (err: any) {
      console.warn(`[ConfigManager] Error reading ${this.configFilePath}, falling back to defaults:`, err.message);
    }

    // First run: persist default config to disk
    this.saveConfig(DEFAULT_CONFIG);
    return DEFAULT_CONFIG;
  }

  public getConfig(): AppConfig {
    this.config = this.loadConfig();
    return { ...this.config };
  }

  public updateConfig(partial: Partial<AppConfig>, persist: boolean = true): AppConfig {
    this.config = { ...this.config, ...partial };
    if (persist) {
      this.saveConfig(this.config);
    }
    return { ...this.config };
  }

  private saveConfig(cfg: AppConfig): void {
    try {
      const dir = path.dirname(this.configFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.configFilePath, JSON.stringify(cfg, null, 2), 'utf-8');
      console.log(`[ConfigManager] Configuration saved to ${this.configFilePath}`);
    } catch (err: any) {
      // If saving locally failed due to permissions, write to AppData config
      const appDataConfig = path.join(path.dirname(WRITABLE_DATA_DIR), 'app-config.json');
      try {
        this.configFilePath = appDataConfig;
        fs.writeFileSync(appDataConfig, JSON.stringify(cfg, null, 2), 'utf-8');
        console.log(`[ConfigManager] Configuration safely persisted in AppData: ${appDataConfig}`);
      } catch (innerErr: any) {
        console.error(`[ConfigManager] Failed to write configuration:`, innerErr.message);
      }
    }
  }
}

export const configManager = new ConfigManager();
export const config = configManager.getConfig();
