@echo off
title WhatsApp Cloud API Platform - 1-Click Installer
color 0A

echo ==============================================================================
echo   Installing Dependencies for WhatsApp Cloud API Standalone Platform
echo   Developed by Logic First Technologies
echo ==============================================================================
echo.

echo [1/3] Checking Node.js installation...
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is NOT installed! Please install Node.js v18+ from https://nodejs.org
    pause
    exit /b 1
)
node -v

echo.
echo [2/3] Installing Backend Dependencies...
cd backend
if not exist .env (
    echo Creating backend .env file from .env.example...
    copy .env.example .env >nul
)
call npm install
cd ..

echo.
echo [3/3] Installing Frontend Dependencies...
cd frontend
if not exist .env (
    echo Creating frontend .env file from .env.example...
    copy .env.example .env >nul
)
call npm install
cd ..

echo.
echo ==============================================================================
echo   Installation Completed Successfully!
echo   To start production dashboard, run: start.bat
echo   To start in development mode, run:  start-dev.bat
echo   To rebuild from source, run:        build.bat
echo ==============================================================================
pause
