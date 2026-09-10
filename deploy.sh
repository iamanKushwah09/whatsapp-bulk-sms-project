#!/usr/bin/env bash
# ==============================================================================
# 🚀 WhatsApp Bulk SMS Platform - Linux VPS Production Deployment Script
# ==============================================================================
set -e

echo "=========================================="
echo " Starting WhatsApp Bulk Production Deploy "
echo "=========================================="

# 1. Check Node.js and PM2
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install Node.js >= 20."
    exit 1
fi

if ! command -v pm2 &> /dev/null; then
    echo "📦 Installing PM2 globally..."
    npm install -g pm2
fi

# 2. Create logs directory
mkdir -p logs

# 3. Install dependencies for all sub-services
echo "📥 Installing dependencies for all services..."
npm install
npm --prefix UI/super-admin-server install
npm --prefix UI/vendor-backend install
npm --prefix Baileys install
npm --prefix wppconnect-server install
npm --prefix UI/super-admin-frontend install
npm --prefix UI/frontend install

# 4. Build all sub-services in production mode
echo "🏗️ Building production bundles..."
npm --prefix UI/super-admin-server run build
npm --prefix UI/vendor-backend run build
npm --prefix Baileys run build
npm --prefix wppconnect-server run build
npm --prefix UI/super-admin-frontend run build
npm --prefix UI/frontend run build

# 5. Start/Restart services via PM2
echo "🚀 Starting all services via PM2..."
pm2 startOrRestart ecosystem.config.cjs

echo "💾 Saving PM2 process list for auto-boot..."
pm2 save

echo "===================================================="
echo " ✅ Deployment Completed Successfully!"
echo " 🌐 Client UI Portal: http://<your-ip>:3000"
echo " 🛡️ Super Admin Console: http://<your-ip>:3001"
echo " 📊 PM2 Status: pm2 status"
echo " 📜 PM2 Logs: pm2 logs"
echo "===================================================="
