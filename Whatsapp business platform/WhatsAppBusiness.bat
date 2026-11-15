@echo off
cd /d "%~dp0"
title WhatsApp Business Cloud API & ERP Station - Logic First Technologies
color 0A

echo ==============================================================================
echo   WhatsApp Business Cloud API Standalone Station
echo   Developed by Logic First Technologies
echo   - Local Dashboard & ERP API (Auto Port Scanner Active)
echo   - Database: Embedded SQLite (Zero Config)
echo ==============================================================================
echo.

"%~dp0runtime\node.exe" "%~dp0backend\dist\server.js"

pause

