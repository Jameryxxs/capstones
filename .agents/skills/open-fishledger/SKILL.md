---
name: open-fishledger
description: >-
  Starts the FishLedger PWA server (Django Daphne ASGI serving the built React PWA,
  REST API, and WebSockets on port 8000) and opens a public Cloudflare HTTPS tunnel
  so the user or their classmates can immediately test FishLedger and live phone GPS.
  Use this skill whenever the user says "/open-fishledger", "open fishledger",
  "open the server", "start fishledger", or asks for a live link to test the app.
---

# Open FishLedger Live Server & Public HTTPS Tunnel

Run this runbook whenever the user wants to launch FishLedger for local PC testing or mobile phone PWA / Live GPS testing.

## Steps

1. **Check for an already-running server and tunnel:**
   - Call `manage_task` with `Action: "list"` to see if Daphne (`port 8000`) and `cloudflared.exe` are already running in this conversation.
   - If both are already running, check the `cloudflared` task log via `manage_task` (`Action: "status"`) to retrieve the active `https://*.trycloudflare.com` URL and verify it returns HTTP 200 before replying.

2. **Verify `frontend/build/index.html` exists:**
   - Daphne serves the compiled React PWA directly from `c:\Users\albert\THESIS\frontend\build\`.
   - Only run `cd c:\Users\albert\THESIS\frontend; $env:CI='false'; $env:GENERATE_SOURCEMAP='false'; npm.cmd run build` if `frontend\build\index.html` is missing or the user explicitly made unbuilt React edits.

3. **Start Daphne ASGI Server (if port 8000 is not already listening):**
   - Check if port 8000 is already bound (`Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue`).
   - If not bound, start Daphne outside the sandbox (`BypassSandbox: true`, `IsDaemon: true`, `WaitMsBeforeAsync: 3000`) so both local browsers and the Cloudflare tunnel can connect:
     ```powershell
     cd c:\Users\albert\THESIS\backend; c:\Users\albert\THESIS\venv\Scripts\daphne.exe -b 0.0.0.0 -p 8000 backend.asgi:application
     ```

4. **Start Cloudflare Public HTTPS Tunnel (if not already running):**
   - Confirm `c:\Users\albert\THESIS\cloudflared.exe` exists (if missing, download `https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe` to `c:\Users\albert\THESIS\cloudflared.exe`).
   - Start the tunnel (`BypassSandbox: true`, `IsDaemon: true`, `WaitMsBeforeAsync: 5000`):
     ```powershell
     c:\Users\albert\THESIS\cloudflared.exe tunnel --url http://127.0.0.1:8000
     ```
   - Read the task output with `manage_task` (`Action: "status"`) to extract the generated `https://<random>.trycloudflare.com` URL.

5. **Verify Live Endpoints:**
   - Probe both `http://127.0.0.1:8000/` and `https://<random>.trycloudflare.com/api/fish/` (`BypassSandbox: true`) to confirm `HTTP 200`.

6. **Reply Clearly to the User:**
   Present:
   - **PC Local Link:** `http://127.0.0.1:8000`
   - **Phone Public HTTPS Link (Live GPS enabled):** `https://<random>.trycloudflare.com`
   - **Live Map Monitoring:** `https://<random>.trycloudflare.com/monitoring`
   - **Demo Logins:**
     - Admin: `admin` / `admin123`
     - Supplier: `supplier1` / `supplier123`
