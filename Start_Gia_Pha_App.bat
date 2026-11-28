@echo off
setlocal
cd /d "%~dp0"
title Gia Pha Dong Ho Nguyen Dinh - Launcher

echo ============================================================
echo   Gia Pha Dong Ho Nguyen Dinh - Web Application Launcher
echo ============================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js is not installed or not in PATH.
  echo Please install Node.js LTS from https://nodejs.org/ and try again.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [INFO] Installing dependencies for the first time...
  call npm install
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
)

echo [INFO] Starting local server and opening browser...
echo [INFO] Press Ctrl+C or close this window to stop the application.
echo.

call npm run dev -- --open
if errorlevel 1 (
  echo.
  echo [ERROR] Failed to start the application.
  pause
  exit /b 1
)
