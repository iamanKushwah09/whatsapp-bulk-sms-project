@echo off
title WhatsApp Cloud API Platform - Production Build
color 0B

echo ==============================================================================
echo   Building WhatsApp Cloud API Standalone Platform for Production
echo   Developed by Logic First Technologies
echo ==============================================================================
echo.

echo [1/2] Compiling TypeScript Backend...
cd backend
call npm run build
if %errorlevel% neq 0 (
    echo [ERROR] Backend build failed!
    cd ..
    pause
    exit /b 1
)
cd ..

echo.
echo [2/2] Building Vite React Frontend...
cd frontend
call npm run build
if %errorlevel% neq 0 (
    echo [ERROR] Frontend build failed!
    cd ..
    pause
    exit /b 1
)
cd ..

echo.
echo ==============================================================================
echo   Production Build Completed Successfully!
echo   Run 'start.bat' to launch the Standalone Station (Port 7050).
echo ==============================================================================
pause
