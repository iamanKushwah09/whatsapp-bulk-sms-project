import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { initVendorDb } from './db/init';
import { performPhoneHomeCheck } from './services/phoneHome.service';
import routes from './routes/api.routes';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ extended: true, limit: '100mb' }));

// Normalize double slashes in paths (e.g. //admin/activate -> /admin/activate)
app.use((req, res, next) => {
  if (req.url.includes('//')) {
    req.url = req.url.replace(/\/{2,}/g, '/');
  }
  next();
});

// Mount API routes
app.use(routes);

app.get('/health', (req, res) => {
  res.json({ status: 'ok', server: 'vendor-backend', time: new Date().toISOString() });
});

async function startVendorServer() {
  await initVendorDb();

  // Initial phone-home ping if license key configured
  if (process.env.LICENSE_ID && process.env.LICENSE_KEY) {
    console.log('[VendorServer] Performing initial phone-home verification...');
    await performPhoneHomeCheck();
  } else {
    console.log('[VendorServer] Unactivated state. Run POST /admin/activate to bootstrap.');
  }

  // Periodic phone-home sync every 60 seconds
  setInterval(() => {
    performPhoneHomeCheck().catch(err => {
      console.warn('[PhoneHome] Interval check error:', err.message);
    });
  }, 60000);

  const portNum = Number(PORT);
  app.listen(portNum, '0.0.0.0', () => {
    console.log(`====================================================`);
    console.log(`  Vendor Backend Server running on port ${portNum}      `);
    console.log(`  Activation Endpoint: http://0.0.0.0:${portNum}/admin/activate`);
    console.log(`====================================================`);
  });
}

startVendorServer().catch(err => {
  console.error('Fatal error starting vendor-backend:', err);
});
