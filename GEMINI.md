# FishLedger Project Instructions

## Project Overview
**FishLedger: A Progressive Web App Fish Market Monitoring System with Retailer Information, Supply Source Identification, Automated Report Generation, and Predictive Analytics for Lucena Fish Port Complex**

## Architecture
- **Backend**: Django (Lucena/backend)
  - Custom User Model (Admin, Retailer, Staff)
  - Models for Fish, Retailers, Prices, Supply, etc.
  - JWT Auth for secure API access.
  - AI Forecasting: `LinearRegression` for price prediction.
  - PDF Generation: `reportlab` for Daily Market Bulletins.
- **Frontend**: React (Lucena/frontend)
  - Multi-page routing with `react-router-dom`.
  - Data Visualization with `recharts`.
  - Mapping with `react-leaflet`.

## API Endpoints
- `auth/login/`, `auth/register/`
- `fish/`, `retailers/`, `fish-prices/`
- `dashboard-stats/`: Real-time analytics data.
- `forecast/<id>/`: 7-day AI price prediction.
- `bulletin/`: PDF report download.

## Running the Project
- **One-Command Chatbox Shortcut:** Whenever a user types **`open fishledger`** or **`/open-fishledger`** in the chatbox, follow the workspace skill `.agents/skills/open-fishledger/SKILL.md` to launch Daphne (`0.0.0.0:8000`, serving the built React PWA + REST API + WebSockets) and Cloudflare Quick Tunnel (`cloudflared.exe`), verify HTTP 200, and return the clickable PC and Phone HTTPS links plus login credentials.
- **One-Click Windows Launcher:** Double-click `OPEN_FISHLEDGER.bat` (or run `powershell -ExecutionPolicy Bypass -File .\start_live_https.ps1`).
- **Manual Dev Mode:**
  1. **Backend**: `cd backend` -> `..\venv\Scripts\daphne.exe -b 0.0.0.0 -p 8000 backend.asgi:application`
  2. **Frontend**: `cd frontend` -> `npm.cmd start`

## Default Accounts
- **Admin**: `admin` / `admin123`
- **Supplier**: `supplier1` / `supplier123`
