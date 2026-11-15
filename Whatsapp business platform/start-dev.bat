@echo off
title WhatsApp Business Station - Full Dev Mode (Backend + Frontend)
color 0B

echo ==============================================================================
echo   Launching Development Servers (Hot Reload)
echo   - Backend:  http://localhost:7050
echo   - Frontend: http://localhost:3000
echo ==============================================================================
echo.

start "Backend Server (Port 7050)" cmd /k "cd /d %~dp0backend && npm run dev"
timeout /t 2 /nobreak >nul
start "Frontend Dev (Port 3000)" cmd /k "cd /d %~dp0frontend && npm run dev"

echo Development servers launched in separate windows!

