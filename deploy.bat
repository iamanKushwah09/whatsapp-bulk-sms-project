@echo off
REM ==============================================================================
REM 🚀 WhatsApp Bulk SMS Platform - Windows Production Deployment Script
REM ==============================================================================
echo ==========================================
echo  Starting WhatsApp Bulk Production Deploy 
echo ==========================================

REM 1. Create logs directory
if not exist logs mkdir logs

REM 2. Install dependencies
echo 📥 Installing dependencies for all services...
call npm install
call npm --prefix UI\super-admin-server install
call npm --prefix UI\vendor-backend install
call npm --prefix Baileys install
call npm --prefix wppconnect-server install
call npm --prefix UI\super-admin-frontend install
call npm --prefix UI\frontend install

REM 3. Build all sub-services in production mode
echo 🏗️ Building production bundles...
call npm --prefix UI\super-admin-server run build
call npm --prefix UI\vendor-backend run build
call npm --prefix Baileys run build
call npm --prefix wppconnect-server run build
call npm --prefix UI\super-admin-frontend run build
call npm --prefix UI\frontend run build

REM 4. Start services via PM2
echo 🚀 Starting all services via PM2...
call npx pm2 start ecosystem.config.cjs

echo ====================================================
echo  ✅ Windows Deployment Completed Successfully!
echo  🌐 Client UI Portal: http://localhost:3000
echo  🛡️ Super Admin Console: http://localhost:3001
echo  📊 Check Status: npm run status
echo  📜 View Logs: npm run logs
echo ====================================================
