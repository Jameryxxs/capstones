import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent / "db.sqlite3"


def clear_all_vessels():
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()

    # Check counts before
    before_vessels = cur.execute("SELECT count(*) FROM api_supplysource").fetchone()[0]
    before_deliveries, before_kg = cur.execute(
        "SELECT count(*), sum(quantity) FROM api_fishdelivery"
    ).fetchone()
    print(f"Before cleanup: {before_vessels} vessels | {before_deliveries:,} deliveries ({before_kg:,} kg)")

    # Disable foreign key enforcement during table rebuild
    conn.execute("PRAGMA foreign_keys = OFF;")

    with conn:
        # Ensure every delivery has its origin municipality saved in remarks before unlinking supply_source_id
        conn.execute(
            """
            UPDATE api_fishdelivery
            SET remarks = COALESCE(
                remarks,
                'Official Port Unloading (' || COALESCE(
                    (
                        SELECT l.location_name
                        FROM api_supplysource s
                        LEFT JOIN api_fishinglocation l ON s.fishing_location_id = l.id
                        WHERE s.id = api_fishdelivery.supply_source_id
                    ),
                    'Tayabas Bay'
                ) || ')'
            )
            """
        )

        # Rebuild api_fishdelivery with supply_source_id NULLABLE (so historical supply stays intact with 0 vessels)
        conn.execute(
            """
            CREATE TABLE api_fishdelivery_new (
                id integer NOT NULL PRIMARY KEY AUTOINCREMENT,
                quantity integer NOT NULL,
                delivery_date date NOT NULL,
                delivery_status varchar(20) NOT NULL,
                remarks text NULL,
                fish_id bigint NOT NULL REFERENCES api_fish (id) DEFERRABLE INITIALLY DEFERRED,
                retailer_id bigint NULL REFERENCES api_retailer (id) DEFERRABLE INITIALLY DEFERRED,
                supply_source_id bigint NULL REFERENCES api_supplysource (id) DEFERRABLE INITIALLY DEFERRED
            )
            """
        )

        conn.execute(
            """
            INSERT INTO api_fishdelivery_new
            (id, quantity, delivery_date, delivery_status, remarks, fish_id, retailer_id, supply_source_id)
            SELECT id, quantity, delivery_date, delivery_status, remarks, fish_id, retailer_id, NULL
            FROM api_fishdelivery
            """
        )

        conn.execute("DROP TABLE api_fishdelivery")
        conn.execute("ALTER TABLE api_fishdelivery_new RENAME TO api_fishdelivery")

        # Recreate indexes on api_fishdelivery
        conn.execute(
            "CREATE INDEX IF NOT EXISTS api_fishdel_deliver_b9e2b3_idx ON api_fishdelivery (delivery_date, fish_id, delivery_status)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS api_fishdel_deliver_7f21a1_idx ON api_fishdelivery (delivery_date)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS api_fishdel_retaile_6b7d12_idx ON api_fishdelivery (retailer_id, fish_id)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS api_fishdelivery_fish_id ON api_fishdelivery (fish_id)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS api_fishdelivery_retailer_id ON api_fishdelivery (retailer_id)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS api_fishdelivery_supply_source_id ON api_fishdelivery (supply_source_id)"
        )

        # Also unlink any historical audit table references if present
        tables = [r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()]
        if "api_historicalfishdelivery" in tables:
            conn.execute("UPDATE api_historicalfishdelivery SET supply_source_id = NULL")

        # Delete all 90 vessels from api_supplysource
        conn.execute("DELETE FROM api_supplysource")

    conn.execute("PRAGMA foreign_keys = ON;")

    after_vessels = cur.execute("SELECT count(*) FROM api_supplysource").fetchone()[0]
    after_deliveries, after_kg = cur.execute(
        "SELECT count(*), sum(quantity) FROM api_fishdelivery"
    ).fetchone()
    print(f"After cleanup : {after_vessels} vessels | {after_deliveries:,} deliveries ({after_kg:,} kg)")
    conn.close()


if __name__ == "__main__":
    clear_all_vessels()
