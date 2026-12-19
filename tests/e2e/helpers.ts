import { expect, type Page } from '@playwright/test';

export const CSV_HEADERS = [
  '物料编码',
  '名称',
  '类别',
  '封装类型',
  '数量',
  '单位',
  '存放位置',
  '最低库存预警值',
  '购买来源',
  '备注',
  '阻值',
  '精度',
  '功率',
  '容值',
  '耐压',
  '材质',
  '型号',
  '工作电压',
  '接口类型',
] as const;

type ColumnKey =
  | 'code'
  | 'name'
  | 'category'
  | 'pkg'
  | 'qty'
  | 'unit'
  | 'loc'
  | 'min'
  | 'source'
  | 'remark'
  | 'resistance'
  | 'tolerance'
  | 'power'
  | 'capacitance'
  | 'voltage'
  | 'dielectric'
  | 'model'
  | 'workingVoltage'
  | 'interfaceType';

const COLUMN_KEYS: ColumnKey[] = [
  'code',
  'name',
  'category',
  'pkg',
  'qty',
  'unit',
  'loc',
  'min',
  'source',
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
];

function escapeCsv(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function buildCsv(rows: Array<Partial<Record<ColumnKey, string>>>): string {
  return [CSV_HEADERS.join(','), ...rows.map((row) => COLUMN_KEYS.map((key) => escapeCsv(row[key] ?? '')).join(','))].join(
    '\r\n',
  );
}

export function card(page: Page, code: string) {
  return page.locator(`[data-testid="material-card"][data-code="${code}"]`);
}

export function lowCards(page: Page) {
  return page.locator('[data-testid="material-card"][data-low="true"]');
}

export async function openApp(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId('material-card').first()).toBeVisible({ timeout: 30_000 });
}

export async function navigateViaDrawer(page: Page, key: 'all' | 'alerts' | 'data'): Promise<void> {
  await page.getByTestId('open-menu').click();
  const drawer = page.getByTestId('side-drawer');
  await expect(drawer).toBeVisible();
  await drawer.getByTestId(`nav-${key}`).click();
  await expect(drawer).not.toBeVisible();
}

export async function searchFor(page: Page, text: string): Promise<void> {
  const search = page.getByTestId('material-search');
  await search.fill(text);
  await expect(search).toHaveValue(text);
  // Let the 220 ms debounce pass and the SQLite query settle.
  await page.waitForTimeout(360);
}

export async function saveSimpleMaterial(
  page: Page,
  fields: {
    code: string;
    name: string;
    quantity?: string;
    unit?: '个' | '盘' | '卷';
    packageName?: string;
    minStock?: string;
    location?: string;
    purchaseSource?: string;
    category?: 'resistor' | 'capacitor' | 'module' | 'other';
  },
): Promise<void> {
  await page.getByTestId('fab-add').click();
  await expect(page.getByTestId('material-form-dialog')).toBeVisible();
  await page.locator('#material-field-code').fill(fields.code);
  await page.locator('#material-field-name').fill(fields.name);
  if (fields.category) {
    await page.getByTestId(`form-category-${fields.category}`).click();
  }
  if (fields.packageName) await page.locator('#material-field-package').fill(fields.packageName);
  if (fields.location) await page.locator('#material-field-location').fill(fields.location);
  if (fields.quantity) await page.locator('#material-field-quantity').fill(fields.quantity);
  if (fields.unit) await page.locator('#material-field-unit').selectOption(fields.unit);
  if (fields.minStock !== undefined) await page.locator('#material-field-minStock').fill(fields.minStock);
  if (fields.purchaseSource) await page.locator('#material-field-purchaseSource').fill(fields.purchaseSource);
  await page.getByTestId('save-material').click();
  await expect(page.getByTestId('material-form-dialog')).not.toBeVisible();
}
