# FishLedger — Unified Live HTTPS Server & Public Tunnel Launcher
# Runs Django Daphne (React PWA + REST API + WebSockets on port 8000)
# and exposes it over a free public HTTPS URL via Cloudflare Quick Tunnel
# (supports mobile browser GPS + wss:// WebSockets with zero account needed).

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$DaphneExe = Join-Path $Root "venv\Scripts\daphne.exe"
$PythonExe = Join-Path $Root "venv\Scripts\python.exe"
$CloudflaredExe = Join-Path $Root "cloudflared.exe"

if (-not (Test-Path $CloudflaredExe)) {
    Write-Host "Downloading official Cloudflare Tunnel binary (cloudflared.exe)..." -ForegroundColor Cyan
    Invoke-WebRequest -Uri "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe" -OutFile $CloudflaredExe
}

Write-Host "Starting Daphne ASGI server on http://0.0.0.0:8000 ..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\backend'; & '$DaphneExe' -b 0.0.0.0 -p 8000 backend.asgi:application" -WindowStyle Normal

Start-Sleep -Seconds 3

Write-Host "Starting Live Vessel Simulator (HTTP + WebSocket Broadcast)..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\backend'; & '$PythonExe' simulate_vessels.py --url http://127.0.0.1:8000/api --interval 4" -WindowStyle Minimized

Write-Host "Opening Public HTTPS Tunnel (wait for the https://*.trycloudflare.com URL below)..." -ForegroundColor Cyan
& $CloudflaredExe tunnel --url http://127.0.0.1:8000
