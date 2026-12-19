"""Generate a schema-version-1 database copied from the v1.1 release, for upgrade tests."""

from __future__ import annotations

import sqlite3
from pathlib import Path

OUT = Path(__file__).resolve().parent / "legacy-v1.sqlite"

V1_SCHEMA = """
CREATE TABLE materials (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL COLLATE NOCASE UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('resistor', 'capacitor', 'module', 'other')),
  package TEXT NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 0 AND 999999999),
  unit TEXT NOT NULL CHECK (unit IN ('个', '盘', '卷')),
  location TEXT NOT NULL DEFAULT '',
  minStock INTEGER CHECK (minStock IS NULL OR minStock BETWEEN 0 AND 999999999),
  purchaseSource TEXT NOT NULL DEFAULT '',
  remark TEXT NOT NULL DEFAULT '',
  resistance TEXT NOT NULL DEFAULT '',
  tolerance TEXT NOT NULL DEFAULT '',
  power TEXT NOT NULL DEFAULT '',
  capacitance TEXT NOT NULL DEFAULT '',
  voltage TEXT NOT NULL DEFAULT '',
  dielectric TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  workingVoltage TEXT NOT NULL DEFAULT '',
  interfaceType TEXT NOT NULL DEFAULT '',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
) STRICT;
CREATE INDEX idx_materials_category ON materials (category);
CREATE INDEX idx_materials_package ON materials (package);
CREATE INDEX idx_materials_location ON materials (location);
CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
"""

ROWS = [
    ("LEGACY-R1", "旧库 10kΩ 电阻", "resistor", "0402", 120, "个", "旧库A柜", 50, "旧来源", "升级前录入", "10kΩ", "±1%", "0.0625W", "", "", "", "", "", ""),
    ("LEGACY-C1", "旧库 100nF 电容", "capacitor", "0603", 30, "个", "旧库B柜", 40, "旧来源", "", "", "", "", "100nF", "50V", "X7R", "", "", ""),
    ("LEGACY-M1", "旧库 ESP32 模块", "module", "SMD-38", 5, "个", "旧库C柜", 2, "旧来源", "", "", "", "", "", "", "", "ESP32-WROOM-32E", "3.3V", "Wi-Fi + BLE"),
    ("LEGACY-O1", "旧库 接线端子", "other", "直插", 8, "个", "旧库D柜", 10, "拆机", "", "", "", "", "", "", "", "", "", ""),
]


def main() -> None:
    if OUT.exists():
        OUT.unlink()
    db = sqlite3.connect(OUT)
    try:
        db.executescript(V1_SCHEMA)
        db.execute("INSERT INTO app_meta (key, value) VALUES ('seeded', '1')")
        timestamp = "2026-01-02T03:04:05.000Z"
        placeholders = ", ".join("?" for _ in range(21))
        for row in ROWS:
            db.execute(
                "INSERT INTO materials (code, name, category, package, quantity, unit, location, minStock, purchaseSource, remark, "
                "resistance, tolerance, power, capacitance, voltage, dielectric, model, workingVoltage, interfaceType, createdAt, updatedAt) "
                f"VALUES ({placeholders})",
                (*row, timestamp, timestamp),
            )
        db.execute("PRAGMA user_version = 1")
        db.commit()
    finally:
        db.close()
    print(f"wrote {OUT} ({OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
