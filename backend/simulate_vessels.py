"""
Real-Time Vessel Tracking Simulator for FishLedger (HTTP + WebSocket Broadcast)
Posts live position updates through Django's REST endpoint (/api/supply-sources/<id>/update_location/)
so Daphne broadcasts real-time VESSEL_LOCATION_UPDATE frames to all connected browsers via WebSockets.
"""
import argparse
import math
import os
import time
import requests

PORT_LAT = 13.9038
PORT_LNG = 121.6214
STEP_DEGREES = 0.0045  # ~500 meters per tick

# Starting fishing ground coordinates when resetting a docked vessel for continuous demo
GROUND_STARTS = {
    "F/B Queen Tayabas I": (13.8420, 121.6580),
    "F/B Sta. Catalina": (13.9250, 121.7450),
    "F/B Quezon Pride IV": (14.1200, 121.9100),
    "F/B San Miguel Arcangel": (14.2100, 122.0200),
    "F/B Lamon Star": (14.0010, 121.9250),
    "F/B Pacific Tambakol": (13.6800, 122.3500),
    "F/B Verde Passage II": (13.7450, 121.1850),
    "F/B Northern Quezon": (14.5200, 121.7600),
    "Quezon Cold-Chain Truck #04": (13.9610, 121.5280),
    "Mt. Banahaw Reefer Van #02": (14.0150, 121.4020),
}


def login(api_base, username, password):
    resp = requests.post(
        f"{api_base}/auth/login/",
        json={"username": username, "password": password},
        timeout=10,
    )
    resp.raise_for_status()
    return resp.json()["access"]


def simulate(api_base, username, password, interval):
    api_base = api_base.rstrip("/")
    print(f"Vessel Tracking Simulator connecting to {api_base} ...", flush=True)
    token = login(api_base, username, password)
    headers = {"Authorization": f"Bearer {token}"}
    print("Authenticated! Streaming live GPS updates via Daphne WebSockets (Ctrl+C to stop).", flush=True)

    docked_ticks = {}

    try:
        while True:
            resp = requests.get(f"{api_base}/supply-sources/", headers=headers, timeout=10)
            if resp.status_code == 401:
                token = login(api_base, username, password)
                headers = {"Authorization": f"Bearer {token}"}
                continue
            resp.raise_for_status()
            boats = resp.json()

            active = [b for b in boats if b.get("status") == "in_transit"]
            if not active:
                # Re-launch one vessel from its fishing ground so the live map keeps demonstrating
                for b in boats:
                    name = b.get("boat_name") or b.get("supplier_name")
                    if name in GROUND_STARTS:
                        slat, slng = GROUND_STARTS[name]
                        requests.post(
                            f"{api_base}/supply-sources/{b['id']}/update_location/",
                            headers=headers,
                            json={"lat": slat, "lng": slng, "status": "in_transit"},
                            timeout=10,
                        )
                        print(f"Re-launched {name} from ({slat:.4f}, {slng:.4f})", flush=True)
                        break
                time.sleep(interval)
                continue

            for b in active:
                bid = b["id"]
                name = b.get("boat_name") or b.get("supplier_name")
                cur_lat = float(b["current_lat"] or PORT_LAT + 0.05)
                cur_lng = float(b["current_lng"] or PORT_LNG + 0.05)

                d_lat = PORT_LAT - cur_lat
                d_lng = PORT_LNG - cur_lng
                dist = math.hypot(d_lat, d_lng)

                if dist < STEP_DEGREES:
                    new_lat, new_lng, new_status = PORT_LAT, PORT_LNG, "docked"
                    docked_ticks[bid] = 0
                    print(f"[ARRIVED] {name} docked at PFDA Lucena Fish Port Complex", flush=True)
                else:
                    new_lat = round(cur_lat + (d_lat / dist) * STEP_DEGREES, 6)
                    new_lng = round(cur_lng + (d_lng / dist) * STEP_DEGREES, 6)
                    new_status = "in_transit"
                    print(f"[MOVE] {name} -> ({new_lat:.4f}, {new_lng:.4f})", flush=True)

                requests.post(
                    f"{api_base}/supply-sources/{bid}/update_location/",
                    headers=headers,
                    json={"lat": new_lat, "lng": new_lng, "status": new_status},
                    timeout=10,
                )

            time.sleep(interval)
    except KeyboardInterrupt:
        print("\nVessel simulator stopped.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="FishLedger Real-Time WebSocket Vessel Simulator")
    parser.add_argument("--url", default=os.environ.get("FISHLEDGER_API_URL", "http://127.0.0.1:8000/api"))
    parser.add_argument("--username", default=os.environ.get("FISHLEDGER_USER", "admin"))
    parser.add_argument("--password", default=os.environ.get("FISHLEDGER_PASS", "admin123"))
    parser.add_argument("--interval", type=float, default=3.0)
    args = parser.parse_args()
    simulate(args.url, args.username, args.password, args.interval)
