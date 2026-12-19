export const BUILTIN_CATEGORY_KEYS = ['resistor', 'capacitor', 'module', 'other'] as const;
export type BuiltinCategoryKey = (typeof BUILTIN_CATEGORY_KEYS)[number];
/** Material.category stores a category key: one of the built-ins or a generated c_xxx custom key. */
export type Category = string;

export const CUSTOM_CATEGORY_TONES = ['teal', 'rose', 'olive', 'slate', 'gold', 'plum'] as const;
export type CategoryTone = BuiltinCategoryKey | (typeof CUSTOM_CATEGORY_TONES)[number];

export interface CategoryDef {
  key: Category;
  label: string;
  builtin: boolean;
  sortOrder: number;
}

export const BUILTIN_CATEGORIES: CategoryDef[] = [
  { key: 'resistor', label: '电阻', builtin: true, sortOrder: 10 },
  { key: 'capacitor', label: '电容', builtin: true, sortOrder: 20 },
  { key: 'module', label: '模块', builtin: true, sortOrder: 30 },
  { key: 'other', label: '其他', builtin: true, sortOrder: 40 },
];

export const UNITS = ['个', '盘', '卷'] as const;
export type Unit = (typeof UNITS)[number];

export const MAX_QUANTITY = 999_999_999;

export const EXTENSION_FIELDS = [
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
export type ExtensionFieldKey = (typeof EXTENSION_FIELDS)[number];

export interface Material {
  id: number;
  code: string;
  name: string;
  category: Category;
  package: string;
  quantity: number;
  unit: Unit;
  location: string;
  minStock: number | null;
  purchaseSource: string;
  remark: string;
  resistance: string;
  tolerance: string;
  power: string;
  capacitance: string;
  voltage: string;
  dielectric: string;
  model: string;
  workingVoltage: string;
  interfaceType: string;
  createdAt: string;
  updatedAt: string;
}

/** The fields a user can write. Stock alert and timestamps are managed by the app. */
export type MaterialInput = Omit<Material, 'id' | 'createdAt' | 'updatedAt'>;
export type MaterialFieldKey = keyof MaterialInput;

export const MATERIAL_FIELD_KEYS: MaterialFieldKey[] = [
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
  ...EXTENSION_FIELDS,
];

export type RawMaterialInput = Record<MaterialFieldKey, string>;

export interface ExtensionFieldDef {
  key: ExtensionFieldKey;
  label: string;
  placeholder: string;
}

export interface CategoryMeta {
  key: string;
  label: string;
  mainSpecField: ExtensionFieldKey | 'name';
  specLabel: string;
  extFields: ExtensionFieldDef[];
}

export const CATEGORY_META: Record<BuiltinCategoryKey, CategoryMeta> = {
  resistor: {
    key: 'resistor',
    label: '电阻',
    mainSpecField: 'resistance',
    specLabel: '阻值',
    extFields: [
      { key: 'resistance', label: '阻值', placeholder: '如 10kΩ' },
      { key: 'tolerance', label: '精度', placeholder: '如 ±1%' },
      { key: 'power', label: '功率', placeholder: '如 0.0625W' },
    ],
  },
  capacitor: {
    key: 'capacitor',
    label: '电容',
    mainSpecField: 'capacitance',
    specLabel: '容值',
    extFields: [
      { key: 'capacitance', label: '容值', placeholder: '如 100nF' },
      { key: 'voltage', label: '耐压', placeholder: '如 50V' },
      { key: 'dielectric', label: '材质', placeholder: '如 X7R / C0G' },
    ],
  },
  module: {
    key: 'module',
    label: '模块',
    mainSpecField: 'model',
    specLabel: '型号',
    extFields: [
      { key: 'model', label: '型号', placeholder: '如 ESP32-WROOM-32E' },
      { key: 'workingVoltage', label: '工作电压', placeholder: '如 3.3V' },
      { key: 'interfaceType', label: '接口类型', placeholder: '如 Wi-Fi + BLE / I²C' },
    ],
  },
  other: {
    key: 'other',
    label: '其他',
    mainSpecField: 'name',
    specLabel: '名称',
    extFields: [],
  },
};

export const FIELD_LABELS: Record<MaterialFieldKey, string> = {
  code: '物料编码',
  name: '名称',
  category: '类别',
  package: '封装类型',
  quantity: '数量',
  unit: '单位',
  location: '存放位置',
  minStock: '最低库存预警值',
  purchaseSource: '购买来源',
  remark: '备注',
  resistance: '阻值',
  tolerance: '精度',
  power: '功率',
  capacitance: '容值',
  voltage: '耐压',
  dielectric: '材质',
  model: '型号',
  workingVoltage: '工作电压',
  interfaceType: '接口类型',
};

export const FIELD_MAX_LENGTHS: Partial<Record<MaterialFieldKey, number>> = {
  code: 64,
  name: 120,
  package: 64,
  location: 120,
  purchaseSource: 200,
  remark: 1000,
  resistance: 120,
  tolerance: 120,
  power: 120,
  capacitance: 120,
  voltage: 120,
  dielectric: 120,
  model: 120,
  workingVoltage: 120,
  interfaceType: 120,
};

export type SortKey = 'urgent' | 'recent' | 'code' | 'name';
export type MaterialViewMode = 'thumbnail' | 'detail';

export interface MaterialQuery {
  search?: string;
  category?: Category | 'all';
  package?: string;
  location?: string;
  alertsOnly?: boolean;
  sort?: SortKey;
}

export interface InventoryFilters {
  search: string;
  category: Category | 'all';
  package: string;
  location: string;
  alertsOnly: boolean;
  sort: SortKey;
}

export interface InventoryStats {
  total: number;
  warning: number;
  locations: number;
  categories: Record<string, number>;
}

export interface FilterOptions {
  packages: string[];
  locations: string[];
}

export interface ListResult {
  items: Material[];
  totalMatched: number;
  stats: InventoryStats;
  filterOptions: FilterOptions;
  categories: CategoryDef[];
}

export interface StorageStatus {
  storage: 'indexeddb' | 'memory';
  sqliteVersion: string;
  driver: 'sqlite-wasm';
}

export type ImportAction = 'create' | 'merge' | 'update' | 'skip';

export interface ImportRawRow {
  rowNumber: number;
  raw: RawMaterialInput;
  rowErrors: string[];
}

export interface ImportMatchSummary {
  id: number;
  code: string;
  name: string;
  quantity: number;
  unit: Unit;
  package: string;
  location: string;
  category: Category;
  mainSpec: string;
  minStock: number | null;
}

export type ImportConflictKind = 'none' | 'code' | 'spec' | 'unit' | 'both' | 'same' | 'invalid';

export interface ImportPreviewRow {
  rowNumber: number;
  raw: RawMaterialInput;
  input: MaterialInput | null;
  errors: string[];
  valid: boolean;
  categoryLabel: string;
  specSummary: string;
  codeMatch?: ImportMatchSummary;
  specMatch?: ImportMatchSummary;
  /** Same category + package + main spec, but a different unit: numeric quantities must not be added. */
  unitMismatchMatch?: ImportMatchSummary;
  conflictKind: ImportConflictKind;
  options: ImportAction[];
  defaultAction: ImportAction;
}

export type ImportDecisionMap = Record<number, ImportAction>;

export type ImportRowStatus = 'created' | 'merged' | 'updated' | 'skipped' | 'failed';

export interface ImportRowResult {
  rowNumber: number;
  code: string;
  name: string;
  action: ImportAction;
  status: ImportRowStatus;
  message: string;
}

export interface ImportResult {
  total: number;
  created: number;
  merged: number;
  updated: number;
  skipped: number;
  failed: number;
  results: ImportRowResult[];
}

export interface BackupFile {
  app: 'material-library';
  version: 1;
  exportedAt: string;
  /** Added in v1.1; older backups without this field restore with the four built-in categories. */
  categories?: CategoryDef[];
  materials: Material[];
}

export interface DatabaseBackup {
  backup: BackupFile;
}

export interface AppErrorShape {
  code: string;
  message: string;
}
