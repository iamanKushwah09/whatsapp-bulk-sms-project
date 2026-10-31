import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { initDb } from './db/init';
import { initKeys } from './utils/crypto';
import routes from './routes/api.routes';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

// Normalize double slashes in paths
app.use((req, res, next) => {
  if (req.url.includes('//')) {
    req.url = req.url.replace(/\/{2,}/g, '/');
  }
  next();
});

// Mount API routes
app.use(routes);

app.get('/health', (req, res) => {
  res.json({ status: 'ok', server: 'super-admin-server', time: new Date().toISOString() });
});

async function startServer() {
  // Initialize RSA Keys for licensing
  initKeys();

  // Initialize DB tables
  await initDb();

  const portNum = Number(PORT);
  app.listen(portNum, '0.0.0.0', () => {
    console.log(`====================================================`);
    console.log(`  Super Admin License Server running on port ${portNum} `);
    console.log(`  Phone-Home Endpoint: http://0.0.0.0:${portNum}/api/verify-license`);
    console.log(`====================================================`);
  });
}

startServer().catch(err => {
  console.error('Fatal error starting super-admin-server:', err);
});

export { app };
export default app;

