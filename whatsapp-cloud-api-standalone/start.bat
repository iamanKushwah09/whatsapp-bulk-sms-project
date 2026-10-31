@echo off
title WhatsApp Cloud API Platform - Starting Services
color 0E

echo ==============================================================================
echo   Starting WhatsApp Cloud API Standalone Platform
echo ==============================================================================
echo.

echo Launching Backend on Port 5000 in background window...
start "WhatsApp Cloud Backend" cmd /k "cd backend && npm run dev"

timeout /t 3 /nobreak >nul

echo Launching Frontend on Port 3000 in background window...
start "WhatsApp Cloud Frontend" cmd /k "cd frontend && npm run dev"

echo.
echo ==============================================================================
echo   Services Launched!
echo   Frontend: http://localhost:3000
echo   Backend:  http://localhost:5000
echo ==============================================================================

