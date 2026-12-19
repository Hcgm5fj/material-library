export const SCHEMA_VERSION = 2;

export const CATEGORIES_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS categories (
  key TEXT PRIMARY KEY,
  label TEXT NOT NULL COLLATE NOCASE UNIQUE,
  builtin INTEGER NOT NULL DEFAULT 0 CHECK (builtin IN (0, 1)),
  sortOrder INTEGER NOT NULL DEFAULT 0,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
) STRICT;
`;

export const MATERIALS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS materials (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL COLLATE NOCASE UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL REFERENCES categories (key) ON UPDATE CASCADE ON DELETE RESTRICT,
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
`;

export const INDEXES_SQL = `
CREATE INDEX IF NOT EXISTS idx_materials_category ON materials (category);
CREATE INDEX IF NOT EXISTS idx_materials_package ON materials (package);
CREATE INDEX IF NOT EXISTS idx_materials_location ON materials (location);
`;

export const APP_META_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;
`;

export const SCHEMA_SQL = [CATEGORIES_TABLE_SQL, MATERIALS_TABLE_SQL, INDEXES_SQL, APP_META_TABLE_SQL].join('\n');

export const MATERIAL_COLUMNS = [
  'code',
  'name',
  'category',
  'package',
  'quantity',
  'unit',
  'location',
  'minStock',
  'purchaseSource',
  'remark',
  'resistance',
  'tolerance',
  'power',
  'capacitance',
  'voltage',
  'dielectric',
  'model',
  'workingVoltage',
  'interfaceType',
] as const;
