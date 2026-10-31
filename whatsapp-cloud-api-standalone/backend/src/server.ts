import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import apiRoutes from './routes/api.routes';
import { initDatabaseSchema } from './db/schema';
import { loadLicenseFromDb, startHourlyHeartbeat } from './services/phoneHome.service';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
// 50mb payload limit for high-resolution images & PDF attachments
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Health Check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'whatsapp-cloud-api-backend', timestamp: new Date().toISOString() });
});

// Mount Routes
app.use('/api', apiRoutes);
app.use('/webhook', apiRoutes); // Direct webhook mount

// Server Initialization
async function startServer() {
  try {
    // 1. Initialize DB Schema
    await initDatabaseSchema();

    // 2. Load Local License Cache from DB
    await loadLicenseFromDb();

    // 3. Start 1-Hour Heartbeat Scheduler to Super Admin
    startHourlyHeartbeat();

    // 5. Start HTTP Server
    app.listen(PORT, () => {
      console.log(`================================================================`);
      console.log(`🚀 WhatsApp Cloud API Standalone Backend running on port ${PORT}`);
      console.log(`🔗 Super Admin Target: ${process.env.SUPER_ADMIN_SERVER_URL || 'http://localhost:4001'}`);
      console.log(`⏱️ Hourly Heartbeat & 5-Day Offline Grace Protection: ACTIVE`);
      console.log(`================================================================`);
    });
  } catch (err: any) {
    console.error('Fatal Server Boot Error:', err.message);
    process.exit(1);
  }
}

startServer();

