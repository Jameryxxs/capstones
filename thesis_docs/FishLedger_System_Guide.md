# FishLedger: Comprehensive System Guide & Defense Reference

**Full Thesis Title**: *FishLedger: A Progressive Web App Fish Market Monitoring System with Retailer Information, Supply Source Identification, Automated Report Generation, and Predictive Analytics for Lucena Fish Port Complex*

---

## 1. Executive Summary
**FishLedger** is an offline-capable **Progressive Web Application (PWA)** engineered for the **Philippine Fisheries Development Authority (PFDA) – Lucena Fish Port Complex** in Brgy. Dalahican, Lucena City, Quezon (`13.9038° N, 121.6214° E`). It replaces manual paper-and-clipboard market monitoring with a real-time digital command center connecting **Port Administrators & Staff**, **Market Hall Fish Retailers**, **Fishing Vessel Suppliers**, and **Public Consumers**.

---

## 2. Role-Based Architecture & Permissions

| User Role | Access Level & Primary Responsibilities |
| :--- | :--- |
| **1. Port Admin & Staff** | • Record official **Port Fish Supply (`kg`)** unloaded at Dalahican Port in **Data Entry**.<br>• Manage **Supply Sources** (register fishing vessels, reefer trucks, and fishing locations).<br>• Approve **Retailer & Supplier Applications** and assign market stall numbers (`F01–F30`).<br>• Post **Market Advisories / Bulletins** and generate official **PFDA Bantay Presyo PDF Reports**. |
| **2. Fish Retailers** | • Post daily **Retail Prices (`₱/kg`)** and **Stall Availability Status** (`🟢 Available`, `🟡 Low Stock`, `🔴 Sold Out`) on **My Stall**.<br>• Use **⏱️ Hands-Free Auto-Depletion Mode** or **1-Tap Quick Deduct Buttons (`-10 kg`, `Low`, `Sold Out`)** so stall display volume decreases automatically during market hours without typing. |
| **3. Suppliers / Vessels** | • Update **Vessel Status** (`At Sea`, `In Transit`, `Docked at Port`) and arrival schedules on **My Vessel**.<br>• View verified unloading records logged by Port Staff. |
| **4. Consumers / Guests** | • Browse the **Market Price Board** (`🏪 All Stall Offers` or `📊 Species Price Summary`) with automatic **`🏆 BEST PRICE`** badges.<br>• Click **`📍 Locate Stall`** to highlight the exact vendor stall on the **Interactive Stall Map**. |

---

## 3. The 5 Core System Modules

1. **Command Center Dashboard & Population Sufficiency (`Dashboard.jsx`)**:
   - **Lucena City Population (PSA Census)**: `278,924 residents`
   - **Per Capita Fish Consumption (DOST-FNRI / BFAR)**: `36.85 kg/person/year` (`0.10096 kg/person/day`)
   - **Target City Requirement**: `28,160 kg/day` (`197,120 kg / 7-Day` • `844,800 kg / 30-Day` • `10,278,349 kg / 1-Year`)
   - **Sufficiency Thresholds**: `🟢 ≥ 100% Sufficient` | `🟠 70%–99% Moderate Coverage` | `🔴 < 70% Supply Deficit`
   - **Live Port Activity Feed**: Real-time WebSocket stream combining **`🚢 PORT UNLOADINGS (+kg)`** and **`🏷️ STALL PRICES (₱/kg)`** with quick filter tabs.
2. **Interactive Market Stall Map (`MarketMap.jsx`)**:
   - Visual map of **Stalls `F01–F30`** with color-coded stock pins, species filter chips, and one-click stall price inspection.
3. **Live Supply & Origin Fleet Telemetry (`LiveMonitoring.jsx` & `Supply.jsx`)**:
   - Geographic radar map centered on **PFDA – Lucena Fish Port Complex (`13.9038° N, 121.6214° E`)** ranking all Supply Origin Fishing Grounds (`#1–#16`) by landed volume (`kg`) and `%` share, with live vessel Haversine distance/ETA and maritime weather alerts.
4. **Separated Data Entry & Smart Stall Depletion (`DataEntry.jsx` & `MyProducts.jsx`)**:
   - Prevents double-counting: Only **Admin/Staff** log official Port Supply (`FishDelivery`), while **Retailers** manage stall prices and table stock (`FishPrice` / `Inventory`) with offline IndexedDB sync.
5. **Predictive Analytics & Automated PFDA "Bantay Presyo" PDF (`Analytics.jsx`, `Reports.jsx`, `utils.py`)**:
   - 7-Day Machine Learning Price & Supply Forecast, Pearson Supply-to-Price Correlation, 12-Month Seasonality, and 1-click download of the official square **PFDA – Lucena Fish Port Complex "Bantay Presyo" PDF Bulletin**.
