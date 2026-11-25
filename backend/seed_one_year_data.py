import sqlite3
import random
import math
from datetime import date, datetime, timedelta
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent / "db.sqlite3"


def seed_one_year_data():
    print(f"Connecting to database: {DB_PATH}")
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()

    today = date.today()
    start_date = today - timedelta(days=364)  # Exact 365 days inclusive ending today
    now_iso = datetime.now().isoformat()

    print(f"Target 1-Year + Latest Week Window: {start_date} to {today} (365 days)")

    fishes = cur.execute(
        "SELECT id, fish_name, category, average_price FROM api_fish"
    ).fetchall()
    retailers = cur.execute(
        "SELECT id, business_name, stall_number FROM api_retailer WHERE status = 'Active'"
    ).fetchall()
    locations = cur.execute(
        "SELECT id, location_name, province FROM api_fishinglocation"
    ).fetchall()
    suppliers = cur.execute(
        """
        SELECT s.id, s.supplier_name, s.boat_name, l.location_name
        FROM api_supplysource s
        LEFT JOIN api_fishinglocation l ON s.fishing_location_id = l.id
        """
    ).fetchall()
    admin_row = cur.execute(
        "SELECT id FROM api_user WHERE role IN ('admin', 'staff') OR is_superuser = 1 ORDER BY id LIMIT 1"
    ).fetchone()
    admin_id = admin_row[0] if admin_row else 1

    print(
        f"Found {len(fishes)} fish species, {len(retailers)} active retailers, {len(locations)} fishing grounds, {len(suppliers)} registered vessels."
    )

    if not fishes or not retailers:
        raise RuntimeError("Core tables (api_fish, api_retailer) must be populated first.")

    origin_names = [loc[1] for loc in locations] if locations else [
        "Tayabas Bay", "Pagbilao", "Lamon Bay", "Sariaya", "Atimonan", "Polillo", "Panukulan", "Infanta", "Real", "Dolores"
    ]

    # Assign realistic weights to staple Quezon origins so Tayabas Bay, Pagbilao, Lamon Bay, Sariaya lead
    origin_weights = []
    for name in origin_names:
        low = name.lower()
        if "tayabas" in low or "dalahican" in low or "pagbilao" in low:
            origin_weights.append(2.5)
        elif "lamon" in low or "sariaya" in low or "atimonan" in low or "polillo" in low:
            origin_weights.append(1.6)
        else:
            origin_weights.append(0.9)

    high_vol_keywords = ("galunggong", "bangus", "tilapia", "tambakol", "tulingan", "alumahan", "sapsap", "matangbaka", "tunsoy")
    med_vol_keywords = ("pusit", "hipon", "bisugo", "espada", "dilis", "tamban")

    fish_weights = {}
    for fid, fname, fcat, favg in fishes:
        lower = fname.lower()
        if any(k in lower for k in high_vol_keywords):
            fish_weights[fid] = random.uniform(1.35, 1.85)
        elif any(k in lower for k in med_vol_keywords):
            fish_weights[fid] = random.uniform(0.85, 1.20)
        else:
            fish_weights[fid] = random.uniform(0.45, 0.80)

    total_weight = sum(fish_weights.values())
    for fid in fish_weights:
        fish_weights[fid] /= total_weight

    # Target daily port supply ~ 28,350 kg/day (matches Lucena City PSA 278,924 pop daily demand of 28,160 kg/day)
    TARGET_DAILY_PORT_KG = 28350

    # Special 7-day narrative multipliers for the latest week (days 358..364) so the 7-day charts tell a clear story
    latest_week_multipliers = {
        358: 0.99,  # 6 days ago: Normal (~28,100 kg)
        359: 1.04,  # 5 days ago: Strong landings (~29,500 kg)
        360: 0.81,  # 4 days ago: Rough sea dip (~23,000 kg -> prices tick up)
        361: 0.96,  # 3 days ago: Recovery (~27,200 kg)
        362: 1.07,  # 2 days ago: Peak weekend landings (~30,300 kg -> prices soften)
        363: 1.11,  # Yesterday : High volume (~31,400 kg)
        364: 1.03,  # Today     : Sufficient supply (~29,200 kg vs 28,160 kg target)
    }

    deliveries_rows = []
    prices_rows = []
    inventory_rows = []

    random.seed(20261125)

    for day_idx in range(365):
        current_date = start_date + timedelta(days=day_idx)
        date_str = current_date.isoformat()
        day_of_week = current_date.weekday()
        month = current_date.month

        month_factors = {
            1: 0.94, 2: 0.98, 3: 1.08, 4: 1.12, 5: 1.10, 6: 1.04,
            7: 0.90, 8: 0.88, 9: 0.92, 10: 1.01, 11: 1.03, 12: 1.05,
        }
        seasonal_mult = month_factors.get(month, 1.0)
        weekday_mult = 1.07 if day_of_week in (3, 4, 5, 6) else 0.95

        if day_idx in latest_week_multipliers:
            daily_target_kg = TARGET_DAILY_PORT_KG * latest_week_multipliers[day_idx]
        else:
            daily_noise = random.uniform(0.90, 1.10)
            daily_target_kg = TARGET_DAILY_PORT_KG * seasonal_mult * weekday_mult * daily_noise

        if day_idx >= 357:
            active_fishes = fishes
        else:
            active_fishes = random.sample(fishes, k=min(len(fishes), random.randint(15, len(fishes))))

        active_weight_sum = sum(fish_weights[f[0]] for f in active_fishes)

        for fid, fname, fcat, favg in active_fishes:
            base_price = float(favg) if float(favg) > 0 else 180.0
            share = fish_weights[fid] / active_weight_sum
            species_daily_kg = max(120, int(daily_target_kg * share * random.uniform(0.92, 1.08)))

            num_unloadings = random.randint(2, 3)
            part_base = species_daily_kg // num_unloadings
            remainder = species_daily_kg % num_unloadings

            chosen_origins = []
            for u_idx in range(num_unloadings):
                qty = part_base + (remainder if u_idx == 0 else 0)
                ret_id, _, _ = random.choice(retailers)

                if suppliers:
                    sup_id, sup_name, boat_name, loc_name = random.choice(suppliers)
                    origin_label = loc_name or "Tayabas Bay"
                    carrier_label = boat_name or sup_name
                else:
                    sup_id = None
                    origin_label = random.choices(origin_names, weights=origin_weights, k=1)[0]
                    carrier_label = f"F/B {origin_label[:3].upper()}-{random.randint(101, 499)}"

                chosen_origins.append(origin_label)

                deliveries_rows.append(
                    (
                        qty,
                        date_str,
                        "delivered",
                        f"Official Port Unloading via {carrier_label} ({origin_label})",
                        fid,
                        ret_id,
                        sup_id,
                    )
                )

            # Inverse price relationship to daily supply
            expected_species_kg = TARGET_DAILY_PORT_KG * fish_weights[fid]
            supply_ratio = species_daily_kg / max(expected_species_kg, 1.0)
            price_mult = 1.0 - 0.24 * (supply_ratio - 1.0)
            if day_of_week in (5, 6):
                price_mult += 0.02
            trend_drift = 0.03 * math.sin(2 * math.pi * (day_idx + fid * 17) / 45.0)
            daily_species_price = max(45.0, base_price * (price_mult + trend_drift))

            num_retailers_logging = random.randint(4, 7) if day_idx < 358 else random.randint(8, 14)
            sampled_retailers = random.sample(retailers, k=min(len(retailers), num_retailers_logging))

            for ret_id, _, _ in sampled_retailers:
                stall_price = round(max(40.0, daily_species_price + random.uniform(-8.0, 8.0)), 2)
                avail_roll = random.random()
                if avail_roll < 0.78:
                    stall_qty = random.randint(60, 150)
                    remark_txt = "Available at Stall"
                elif avail_roll < 0.94:
                    stall_qty = random.randint(15, 45)
                    remark_txt = "Low Stock on Table"
                else:
                    stall_qty = 0
                    remark_txt = "Out of Stock"

                origin_used = random.choice(chosen_origins) if chosen_origins else "Tayabas Bay"
                prices_rows.append(
                    (
                        stall_price,
                        stall_qty,
                        date_str,
                        remark_txt,
                        now_iso,
                        admin_id,
                        fid,
                        ret_id,
                        origin_used,
                    )
                )

    # Build current Inventory snapshot from today's latest retailer price logs
    latest_by_retailer_fish = {}
    for row in prices_rows:
        stall_price, stall_qty, date_str, remark_txt, _, _, fid, ret_id, _ = row
        if date_str == today.isoformat():
            latest_by_retailer_fish[(ret_id, fid)] = stall_qty

    for ret_id, _, _ in retailers:
        existing_fids = [fid for (r_id, fid) in latest_by_retailer_fish.keys() if r_id == ret_id]
        if len(existing_fids) < 4:
            extra_fishes = random.sample(fishes, k=min(len(fishes), 5))
            for fid, fname, fcat, favg in extra_fishes:
                if (ret_id, fid) not in latest_by_retailer_fish:
                    qty = random.randint(55, 140)
                    latest_by_retailer_fish[(ret_id, fid)] = qty
                    prices_rows.append(
                        (
                            round(float(favg) + random.uniform(-5, 5), 2),
                            qty,
                            today.isoformat(),
                            "Available at Stall",
                            now_iso,
                            admin_id,
                            fid,
                            ret_id,
                            "Tayabas Bay",
                        )
                    )

    for (ret_id, fid), stock_qty in latest_by_retailer_fish.items():
        status_str = "Available" if stock_qty > 0 else "Out of Stock"
        inventory_rows.append(
            (
                stock_qty,
                "kg",
                (today + timedelta(days=3)).isoformat(),
                status_str,
                now_iso,
                fid,
                ret_id,
            )
        )

    with conn:
        conn.execute("DELETE FROM api_fishdelivery")
        conn.execute("DELETE FROM api_fishprice")
        conn.execute("DELETE FROM api_inventory")
        conn.execute("DELETE FROM api_prediction")

        conn.executemany(
            """
            INSERT INTO api_fishdelivery
            (quantity, delivery_date, delivery_status, remarks, fish_id, retailer_id, supply_source_id)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            deliveries_rows,
        )

        conn.executemany(
            """
            INSERT INTO api_fishprice
            (price_per_kilo, quantity_available, market_date, remarks, created_at, created_by_id, fish_id, retailer_id, origin)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            prices_rows,
        )

        conn.executemany(
            """
            INSERT INTO api_inventory
            (stock_quantity, stock_unit, expiration_date, availability_status, updated_at, fish_id, retailer_id)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            inventory_rows,
        )

    last_7_days = cur.execute(
        """
        SELECT d.delivery_date, sum(d.quantity),
               (SELECT round(avg(p.price_per_kilo), 2) FROM api_fishprice p WHERE p.market_date = d.delivery_date)
        FROM api_fishdelivery d
        WHERE d.delivery_date >= ?
        GROUP BY d.delivery_date
        ORDER BY d.delivery_date ASC
        """,
        ((today - timedelta(days=6)).isoformat(),),
    ).fetchall()

    print("\n=== LAST 7 DAYS BREAKDOWN (FOR PROFESSOR DEMO) ===")
    for d_str, total_kg, avg_p in last_7_days:
        suff_pct = round((total_kg / 28160.0) * 100, 1)
        print(f"  {d_str} | Port Supply: {total_kg:,} kg ({suff_pct}% of City Demand) | Avg Retail Price: PHP {avg_p}/kg")

    conn.close()


if __name__ == "__main__":
    seed_one_year_data()
