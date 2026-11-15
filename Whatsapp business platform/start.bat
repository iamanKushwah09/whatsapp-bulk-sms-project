@echo off
title WhatsApp Business Cloud API & ERP Station - Logic First Technologies
color 0A

echo ==============================================================================
echo   WhatsApp Business Cloud API Standalone Station
echo   Developed by Logic First Technologies
echo   - Local Dashboard & ERP API (Port 7050 - Auto Port Scanner Active)
echo   - Database: Embedded SQLite (Zero Config)
echo ==============================================================================
echo.

cd /d "%~dp0backend"
echo [1/2] Verifying Node.js environment...
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is NOT installed! Please install Node.js v18+ from https://nodejs.org
    pause
    exit /b 1
)

echo [2/2] Launching WhatsApp Station on Port 7050...
if exist "dist\server.js" (
    node dist\server.js
) else (
    npm start
)

pause
