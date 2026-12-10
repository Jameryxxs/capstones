@echo off
title FishLedger Live HTTPS Server Launcher
cd /d "%~dp0"
echo Starting FishLedger (Daphne ASGI + Public HTTPS Tunnel)...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start_live_https.ps1"
pause
