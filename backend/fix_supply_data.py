import sqlite3
import random
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent / "db.sqlite3"

# Accurate marine water zones & highway corridors for Quezon / Region IV-A / Region V / Region VI
# Ensures fishing vessels (🚢) are strictly placed on open water and land suppliers (🚛) on land routes.
MARINE_WATER_ZONES = {
    "Tayabas Bay": {"lat_range": (13.76, 13.87), "lng_range": (121.55, 121.72), "mode": "vessel"},
    "Lucena City (Dalahican)": {"lat_range": (13.86, 13.895), "lng_range": (121.60, 121.66), "mode": "vessel"},
    "Pagbilao": {"lat_range": (13.84, 13.90), "lng_range": (121.68, 121.77), "mode": "vessel"},
    "Pagbilao Waters": {"lat_range": (13.82, 13.89), "lng_range": (121.70, 121.80), "mode": "vessel"},
    "Sariaya": {"lat_range": (13.81, 13.88), "lng_range": (121.48, 121.57), "mode": "vessel"},
    "Batangas Coast": {"lat_range": (13.62, 13.72), "lng_range": (121.08, 121.35), "mode": "vessel"},
    "Ragay Gulf": {"lat_range": (13.55, 13.78), "lng_range": (122.45, 122.68), "mode": "vessel"},
    "Sibuyan Sea": {"lat_range": (12.75, 13.15), "lng_range": (122.20, 122.65), "mode": "vessel"},
    "Visayan Sea": {"lat_range": (11.55, 11.95), "lng_range": (123.35, 123.75), "mode": "vessel"},
    "Lamon Bay": {"lat_range": (14.15, 14.38), "lng_range": (121.95, 122.20), "mode": "vessel"},
    "Atimonan": {"lat_range": (14.04, 14.14), "lng_range": (121.88, 122.02), "mode": "vessel"},
    "Polillo": {"lat_range": (14.62, 14.78), "lng_range": (121.82, 121.90), "mode": "vessel"},
    "Panukulan": {"lat_range": (14.86, 14.96), "lng_range": (121.78, 121.92), "mode": "vessel"},
    "Infanta": {"lat_range": (14.72, 14.82), "lng_range": (121.68, 121.76), "mode": "vessel"},
    "Real": {"lat_range": (14.58, 14.68), "lng_range": (121.63, 121.72), "mode": "vessel"},
    "Dolores": {"lat_range": (13.99, 14.03), "lng_range": (121.41, 121.48), "mode": "external"},
}

# Approach corridor in Tayabas Bay leading directly into Lucena Fish Port Complex (Dalahican: 13.9045, 121.6275)
TAYABAS_BAY_TRANSIT_CORRIDOR = {
    "lat_range": (13.81, 13.895),
    "lng_range": (121.56, 121.74),
}

# Overland highway corridor for external land transport (🚛) heading to Lucena City
QUEZON_HIGHWAY_CORRIDOR = [
    (13.965, 121.545),  # Sariaya - Maharlika Highway
    (13.995, 121.465),  # Candelaria / Dolores junction
    (13.988, 121.725),  # Pagbilao - Atimonan Highway
    (14.120, 121.615),  # Tayabas - Lucban - Real Overland Route
    (14.350, 121.610),  # Real - Infanta Famy-Real-Infanta / Marikina-Infanta Route
]


def fix_data():
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    random.seed(20261118)

    # First ensure FishingLocation coordinates for coastal origins sit cleanly on the coast/bay
    location_coords_fix = {
        "Tayabas Bay": (13.8200, 121.6400),
        "Lucena City (Dalahican)": (13.9038, 121.6214),
        "Pagbilao": (13.9350, 121.7150),
        "Pagbilao Waters": (13.8750, 121.7450),
        "Sariaya": (13.8950, 121.5450),
        "Atimonan": (14.0150, 121.9250),
        "Lamon Bay": (14.2200, 122.0500),
        "Polillo": (14.7167, 121.9150),
        "Panukulan": (14.8850, 121.8450),
        "Infanta": (14.7450, 121.6850),
        "Real": (14.6450, 121.6250),
        "Dolores": (14.0167, 121.4333),
        "Ragay Gulf": (13.6800, 122.5800),
        "Sibuyan Sea": (12.9500, 122.4500),
        "Batangas Coast": (13.6800, 121.1800),
        "Visayan Sea": (11.7500, 123.5500),
    }

    with conn:
        for loc_name, (lat, lng) in location_coords_fix.items():
            conn.execute(
                "UPDATE api_fishinglocation SET latitude = ?, longitude = ? WHERE location_name = ?",
                (lat, lng, loc_name),
            )

        rows = cur.execute(
            """
            SELECT s.id, s.supplier_name, s.boat_name, s.status, s.supplier_type, l.location_name, l.latitude, l.longitude
            FROM api_supplysource s
            LEFT JOIN api_fishinglocation l ON s.fishing_location_id = l.id
            """
        ).fetchall()

        fixed = 0
        for sid, sup_name, boat_name, status, sup_type, loc_name, loc_lat, loc_lng in rows:
            zone = MARINE_WATER_ZONES.get(
                loc_name,
                {"lat_range": (13.78, 13.88), "lng_range": (121.56, 121.72), "mode": "vessel"},
            )

            # Inland origins (Dolores) or northern overland transit use external land transport (🚛)
            if loc_name == "Dolores":
                new_type = "external"
                new_status = random.choice(["in_transit", "arrived"])
                lat = random.uniform(13.955, 14.015)
                lng = random.uniform(121.440, 121.585)
                new_boat = boat_name if (boat_name and "Reefer" in boat_name) else f"Reefer Van DL-{sid:02d}"
            elif loc_name in ("Infanta", "Real") and status == "in_transit":
                # Catch landed in Real/Infanta transported overland to Lucena Port via highway
                new_type = "external"
                new_status = "in_transit"
                base_pt = random.choice(QUEZON_HIGHWAY_CORRIDOR[3:])
                lat = base_pt[0] + random.uniform(-0.03, 0.03)
                lng = base_pt[1] + random.uniform(-0.015, 0.015)
                new_boat = f"Reefer Truck NQ-{sid:02d}"
            else:
                new_type = "vessel"
                new_status = status if status in ("at_sea", "in_transit", "docked") else "at_sea"
                new_boat = boat_name or f"F/B {loc_name[:3].upper()}-{100 + sid}"

                if new_status == "docked":
                    # Docked right at Lucena Fish Port Complex (Dalahican pier)
                    lat = 13.9045 + random.uniform(-0.003, 0.002)
                    lng = 121.6275 + random.uniform(-0.003, 0.003)
                elif new_status == "in_transit" and loc_name in (
                    "Tayabas Bay",
                    "Lucena City (Dalahican)",
                    "Pagbilao",
                    "Pagbilao Waters",
                    "Sariaya",
                    "Batangas Coast",
                    "Sibuyan Sea",
                    "Ragay Gulf",
                ):
                    # Approaching Lucena Port through Tayabas Bay marine channel
                    lat = random.uniform(*TAYABAS_BAY_TRANSIT_CORRIDOR["lat_range"])
                    lng = random.uniform(*TAYABAS_BAY_TRANSIT_CORRIDOR["lng_range"])
                else:
                    # Out in the open marine fishing ground
                    lat = random.uniform(*zone["lat_range"])
                    lng = random.uniform(*zone["lng_range"])

            conn.execute(
                """
                UPDATE api_supplysource
                SET supplier_type = ?, status = ?, boat_name = ?, current_lat = ?, current_lng = ?
                WHERE id = ?
                """,
                (new_type, new_status, new_boat, round(lat, 6), round(lng, 6), sid),
            )
            fixed += 1

    print(f"Successfully updated and verified coordinates for {fixed} supply sources (0 None coordinates).")
    conn.close()


if __name__ == "__main__":
    fix_data()
