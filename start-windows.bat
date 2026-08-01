@echo off
title TDMC School Website - Local Server
echo ============================================
echo   Tilak Dhari Memorial College - Website
echo ============================================
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERROR] Node.js is not installed.
  echo Download it from https://nodejs.org  (LTS version 22 or newer)
  pause & exit /b 1
)
if not exist node_modules (
  echo Installing dependencies - first run only...
  call npm install --no-audit --no-fund
)
set ADMIN_KEY=tdmc-local-2026
echo.
echo  Website     : http://localhost:3000
echo  Admin panel : http://localhost:3000/admin.html
echo  Admin key   : %ADMIN_KEY%
echo.
start "" http://localhost:3000
node server.js
pause
