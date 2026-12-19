import {
  BUILTIN_CATEGORIES,
  BUILTIN_CATEGORY_KEYS,
  CATEGORY_META,
  CUSTOM_CATEGORY_TONES,
  EXTENSION_FIELDS,
  FIELD_LABELS,
  FIELD_MAX_LENGTHS,
  MAX_QUANTITY,
  UNITS,
} from '../types';
import type {
  BuiltinCategoryKey,
  Category,
  CategoryDef,
  CategoryMeta,
  CategoryTone,
  ExtensionFieldKey,
  Material,
  MaterialFieldKey,
  MaterialInput,
  RawMaterialInput,
  Unit,
} from '../types';

export type ValidationErrors = Partial<Record<MaterialFieldKey, string>>;

export interface ValidationResult {
  value: MaterialInput | null;
  errors: ValidationErrors;
}

export function emptyRawMaterial(): RawMaterialInput {
  return {
    code: '',
    name: '',
    category: 'resistor',
    package: '',
    quantity: '',
    unit: '个',
    location: '',
    minStock: '',
    purchaseSource: '',
    remark: '',
    resistance: '',
    tolerance: '',
    power: '',
    capacitance: '',
    voltage: '',
    dielectric: '',
    model: '',
    workingVoltage: '',
    interfaceType: '',
  };
}

export function textValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

export function cleanText(value: unknown): string {
  return textValue(value).replace(/\r\n?/g, '\n').trim();
}

function isBuiltinCategoryKey(key: string): key is BuiltinCategoryKey {
  return (BUILTIN_CATEGORY_KEYS as readonly string[]).includes(key);
}

function normalizeCategoryText(value: unknown): string {
  return textValue(value).normalize('NFKC').trim().toLowerCase();
}

/**
 * Resolve user input (key, current label, or a legacy built-in label) to a category key.
 * Current labels win over legacy aliases, so a custom category may reuse an old label
 * after a built-in category was renamed.
 */
export function categoryFromText(value: unknown, categories: CategoryDef[] = BUILTIN_CATEGORIES): Category | null {
  const raw = textValue(value).trim();
  if (!raw) return null;
  const normalized = normalizeCategoryText(raw);
  const rawLower = raw.toLowerCase();

  for (const category of categories) {
    if (category.key.toLowerCase() === rawLower) return category.key;
  }
  for (const category of categories) {
    if (normalizeCategoryText(category.label) === normalized) return category.key;
  }
  for (const key of BUILTIN_CATEGORY_KEYS) {
    if (!categories.some((category) => category.key === key)) continue;
    if (normalized === key || normalized === normalizeCategoryText(CATEGORY_META[key].label)) return key;
  }
  return null;
}

export function categoryMetaFor(category: Category, categories: CategoryDef[] = BUILTIN_CATEGORIES): CategoryMeta {
  const definition = categories.find((item) => item.key === category);
  if (isBuiltinCategoryKey(category)) {
    const builtin = CATEGORY_META[category];
    return { ...builtin, label: definition?.label ?? builtin.label };
  }
  return {
    key: category,
    label: definition?.label ?? category,
    mainSpecField: 'name',
    specLabel: '名称',
    extFields: [],
  };
}

export function categoryToneFor(category: Category): CategoryTone {
  if (isBuiltinCategoryKey(category)) return category;
  let hash = 0;
  for (let index = 0; index < category.length; index += 1) {
    hash = (hash * 31 + category.charCodeAt(index)) >>> 0;
  }
  return CUSTOM_CATEGORY_TONES[hash % CUSTOM_CATEGORY_TONES.length];
}

export function codeKey(value: unknown): string {
  return textValue(value).normalize('NFKC').trim().toLowerCase();
}

function matchText(value: unknown): string {
  return textValue(value).normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

export function mainSpecValue(material: Pick<MaterialInput, 'category' | 'resistance' | 'capacitance' | 'model' | 'name'>): string {
  switch (material.category) {
    case 'resistor':
      return material.resistance;
    case 'capacitor':
      return material.capacitance;
    case 'module':
      return material.model;
    default:
      return material.name;
  }
}

/**
 * Two rows represent "the same material" for CSV matching only when category,
 * package and the category's main specification are all present and equal.
 * Whitespace, full-width/half-width forms and Latin letter case are ignored.
 */
export function specKey(
  material: Pick<MaterialInput, 'category' | 'package' | 'resistance' | 'capacitance' | 'model' | 'name'>,
): string | null {
  const pkg = matchText(material.package);
  const spec = matchText(mainSpecValue(material));
  if (!pkg || !spec) return null;
  return [material.category, pkg, spec].join('\u001f');
}

export function isLowStock(material: Pick<Material, 'quantity' | 'minStock'>): boolean {
  return material.minStock !== null && material.quantity <= material.minStock;
}

export function extensionKeysFor(category: Category): ExtensionFieldKey[] {
  return isBuiltinCategoryKey(category) ? CATEGORY_META[category].extFields.map((field) => field.key) : [];
}

export function formatExtSummary(
  material: Partial<Record<ExtensionFieldKey, string>> & { category?: Category },
): string {
  if (!material.category) return '';
  return extensionKeysFor(material.category)
    .map((key) => cleanText(material[key]))
    .filter(Boolean)
    .join(' · ');
}

function parseInteger(value: unknown): { value: number | null; empty: boolean; valid: boolean } {
  if (value === null || value === undefined) return { value: null, empty: true, valid: true };
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 0 || value > MAX_QUANTITY) {
      return { value: null, empty: false, valid: false };
    }
    return { value, empty: false, valid: true };
  }
  const raw = textValue(value).trim();
  if (!raw) return { value: null, empty: true, valid: true };
  if (!/^\d+$/.test(raw)) return { value: null, empty: false, valid: false };
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > MAX_QUANTITY) {
    return { value: null, empty: false, valid: false };
  }
  return { value: parsed, empty: false, valid: true };
}

export interface ValidateOptions {
  /** CSV import rejects values that belong to another category instead of silently dropping them. */
  rejectIrrelevantExtensions?: boolean;
  /** Current category definitions from SQLite. Defaults to the four built-ins for pure/unit calls. */
  categories?: CategoryDef[];
}

export function validateMaterialInput(
  raw: Partial<Record<MaterialFieldKey, unknown>>,
  options: ValidateOptions = {},
): ValidationResult {
  const errors: ValidationErrors = {};
  const categories = options.categories ?? BUILTIN_CATEGORIES;
  const values = {} as Record<MaterialFieldKey, string>;
  for (const field of Object.keys(FIELD_LABELS) as MaterialFieldKey[]) {
    values[field] = cleanText(raw[field]);
  }

  const category = categoryFromText(raw.category, categories);
  if (!category) {
    errors.category = '请选择有效的类别';
  }
  const unit = UNITS.find((item) => item === values.unit) ?? null;
  if (!unit) {
    errors.unit = '单位只能选择 个、盘、卷';
  }

  if (!values.code) errors.code = '请填写物料编码';
  if (!values.name) errors.name = '请填写名称';

  const quantity = parseInteger(raw.quantity);
  if (quantity.empty) errors.quantity = '请填写数量';
  else if (!quantity.valid) errors.quantity = `数量需为 0 或正整数，且不超过 ${MAX_QUANTITY.toLocaleString('zh-CN')}`;

  const minStock = parseInteger(raw.minStock);
  if (!minStock.empty && !minStock.valid) {
    errors.minStock = `预警值需为 0 或正整数，且不超过 ${MAX_QUANTITY.toLocaleString('zh-CN')}`;
  }

  for (const [field, max] of Object.entries(FIELD_MAX_LENGTHS) as [MaterialFieldKey, number][]) {
    if (values[field].length > max) {
      errors[field] = `${FIELD_LABELS[field]}不能超过 ${max} 个字符`;
    }
  }

  if (category) {
    const meta = categoryMetaFor(category, categories);
    const allowed = new Set<string>(extensionKeysFor(category));
    for (const field of EXTENSION_FIELDS) {
      if (!allowed.has(field) && values[field]) {
        if (options.rejectIrrelevantExtensions) {
          errors[field] = `“${FIELD_LABELS[field]}”不属于${meta.label}类别，请清空该列或调整类别`;
        }
        values[field] = '';
      }
    }
  } else {
    for (const field of EXTENSION_FIELDS) values[field] = '';
  }

  const hasErrors = Object.keys(errors).length > 0;
  if (hasErrors || !category || !unit || quantity.value === null) {
    return { value: null, errors };
  }

  return {
    value: {
      code: values.code,
      name: values.name,
      category,
      package: values.package,
      quantity: quantity.value,
      unit,
      location: values.location,
      minStock: minStock.empty ? null : minStock.value,
      purchaseSource: values.purchaseSource,
      remark: values.remark,
      resistance: values.resistance,
      tolerance: values.tolerance,
      power: values.power,
      capacitance: values.capacitance,
      voltage: values.voltage,
      dielectric: values.dielectric,
      model: values.model,
      workingVoltage: values.workingVoltage,
      interfaceType: values.interfaceType,
    },
    errors,
  };
}

export function rawFromMaterial(material: MaterialInput): RawMaterialInput {
  return {
    code: material.code,
    name: material.name,
    category: material.category,
    package: material.package,
    quantity: String(material.quantity),
    unit: material.unit,
    location: material.location,
    minStock: material.minStock === null ? '' : String(material.minStock),
    purchaseSource: material.purchaseSource,
    remark: material.remark,
    resistance: material.resistance,
    tolerance: material.tolerance,
    power: material.power,
    capacitance: material.capacitance,
    voltage: material.voltage,
    dielectric: material.dielectric,
    model: material.model,
    workingVoltage: material.workingVoltage,
    interfaceType: material.interfaceType,
  };
}

export function inputFromMaterial(material: Material): MaterialInput {
  const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...input } = material;
  return input;
}

export function unitOf(value: unknown): Unit | null {
  return UNITS.find((item) => item === cleanText(value)) ?? null;
}

export function isCategory(value: unknown, categories: CategoryDef[] = BUILTIN_CATEGORIES): value is Category {
  return categoryFromText(value, categories) !== null;
}
