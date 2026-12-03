import express from 'express';
import http from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { exec } from 'child_process';
import apiRoutes from './routes/api.routes';
import { handleMessageRider } from './controllers/erp.controller';
import { initDatabaseSchema } from './db/schema';
import { loadLicenseFromDb, startHourlyHeartbeat } from './services/phoneHome.service';
import { configManager } from './config/configManager';
import { initSocketServer } from './services/socket.service';

dotenv.config();

const app = express();
const currentConfig = configManager.getConfig();
const DEFAULT_PORT = currentConfig.PORT || 7050;
const HOST = currentConfig.HOST || '0.0.0.0';

// List of browser-restricted or conflict ports (e.g. Chrome/Firefox ERR_UNSAFE_PORT, X11, AirPlay)
const BLOCKED_BROWSER_PORTS = new Set([
  1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 77, 79, 87, 95,
  101, 102, 103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 139, 143, 179,
  389, 465, 512, 513, 514, 515, 526, 530, 531, 532, 540, 556, 563, 587, 601, 636,
  993, 995, 2049, 3659, 4045, 5000, 6000, 6665, 6666, 6667, 6668, 6669, 6697
]);

function isPortSafe(port: number): boolean {
  return !BLOCKED_BROWSER_PORTS.has(port);
}

function startServerOnAvailablePort(
  appInstance: express.Express,
  startingPort: number,
  host: string,
  maxAttempts = 50
): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve, reject) => {
    let attempt = 0;

    const tryPort = (port: number) => {
      while (!isPortSafe(port)) {
        console.log(`[Port Scanner] Skipping browser-restricted port ${port}...`);
        port++;
      }

      const server = http.createServer(appInstance);

      server.once('error', (err: any) => {
        if (err.code === 'EADDRINUSE') {
          console.warn(`⚠️ [Port Busy] Port ${port} is occupied by another process. Trying next port...`);
          attempt++;
          if (attempt >= maxAttempts) {
            reject(new Error(`Unable to find an open port after ${maxAttempts} attempts starting from ${startingPort}.`));
            return;
          }
          server.close();
          tryPort(port + 1);
        } else {
          reject(err);
        }
      });

      server.once('listening', () => {
        resolve({ server, port });
      });

      server.listen(port, host);
    };

    tryPort(startingPort);
  });
}

// Multi-field memory storage for PDF, JPG, documents (configurable max size)
const maxFileSize = (currentConfig.MAX_FILE_SIZE_MB || 50) * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxFileSize }
});

// Middleware
app.use(cors({ origin: currentConfig.CORS_ORIGIN || '*' }));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Health Check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'whatsapp-cloud-api-backend',
    database_engine: configManager.getConfig().DB_ENGINE,
    timestamp: new Date().toISOString()
  });
});

// ─── LogicReminder, Busy, Tally & MessageRider ERP Endpoints ──────────────────
const erpEndpoints = [
  '/business',
  '/whatsappbusiness',
  '/whatsappbusniess', // Handles curl typo gracefully
  '/MessageRider',
  '/messagerider',
  '/api/business',
  '/api/whatsappbusiness',
  '/api/MessageRider',
  '/send-sms',
  '/api/send'
];

erpEndpoints.forEach((routePath) => {
  app.all(routePath, upload.any(), handleMessageRider);
});

// Mount Standard App Routes
app.use('/api', apiRoutes);
app.use('/webhook', apiRoutes); // Direct webhook mount

// ─── Serve Bundled Frontend (Single-Port Desktop & Web Experience) ───────────
const candidateFrontendPaths = [
  path.resolve(__dirname, '../../frontend/dist'),
  path.resolve(__dirname, '../frontend/dist'),
  path.resolve(process.cwd(), 'frontend/dist'),
  path.resolve(process.cwd(), '../frontend/dist'),
  path.resolve(process.cwd(), 'dist/public')
];

const resolvedFrontendPath = candidateFrontendPaths.find((p) => fs.existsSync(p));

if (resolvedFrontendPath) {
  app.use(express.static(resolvedFrontendPath));
  console.log(`[Frontend] Serving bundled React application from: ${resolvedFrontendPath}`);

  // Catch-all handler for client-side routing
  app.get('*', (req, res, next) => {
    if (
      req.path.startsWith('/api') ||
      req.path.startsWith('/business') ||
      req.path.startsWith('/MessageRider') ||
      req.path.startsWith('/webhook') ||
      req.path.startsWith('/health')
    ) {
      return next();
    }
    res.sendFile(path.join(resolvedFrontendPath, 'index.html'));
  });
}

// Server Initialization
async function startServer() {
  try {
    // 1. Initialize DB Schema (SQLite or MySQL)
    await initDatabaseSchema();

    // 2. Load Local License Cache from DB
    await loadLicenseFromDb();

    // 3. Start Hourly Heartbeat Scheduler to Super Admin
    startHourlyHeartbeat();

    // 4. Start HTTP Server with Automatic Port Fallback
    const { server, port: actualPort } = await startServerOnAvailablePort(app, DEFAULT_PORT, HOST);
    initSocketServer(server);
    configManager.updateConfig({ PORT: actualPort }, false);

    const displayHost = HOST === '0.0.0.0' ? 'localhost' : HOST;
    const activeUrl = `http://${displayHost}:${actualPort}`;

    console.log(`================================================================`);
    console.log(`🚀 Logic First Technologies - WhatsApp Business Station`);
    console.log(`🌐 Dashboard URL:           ${activeUrl}`);
    console.log(`📡 ERP / LogicReminder API:  ${activeUrl}/business`);
    console.log(`📡 MessageRider API:        ${activeUrl}/MessageRider`);
    console.log(`💾 Database Engine:         ${configManager.getConfig().DB_ENGINE.toUpperCase()}`);
    console.log(`🔗 Super Admin Target:      ${configManager.getConfig().SUPER_ADMIN_SERVER_URL}`);
    console.log(`⏱️ Hourly Heartbeat & ${configManager.getConfig().OFFLINE_GRACE_DAYS}-Day Offline Grace: ACTIVE`);
    console.log(`================================================================`);

    // Automatically launch default browser on Windows
    const autoOpen = configManager.getConfig().AUTO_OPEN_BROWSER ?? true;
    if (autoOpen && process.platform === 'win32') {
      setTimeout(() => {
        try {
          exec(`start ${activeUrl}`);
        } catch {
          // Ignore if browser launch command is restricted
        }
      }, 1000);
    }
  } catch (err: any) {
    console.error('Fatal Server Boot Error:', err.message);
    process.exit(1);
  }
}

startServer();
