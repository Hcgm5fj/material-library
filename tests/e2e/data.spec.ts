import { expect, test, type Download, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import { buildCsv, card, CSV_HEADERS, lowCards, navigateViaDrawer, openApp, saveSimpleMaterial, searchFor } from './helpers';

async function openDataPage(page: Page): Promise<void> {
  await openApp(page);
  await navigateViaDrawer(page, 'data');
  await expect(page.getByRole('heading', { level: 1, name: '数据管理' })).toBeVisible();
  await expect(page.getByTestId('choose-csv')).toBeVisible();
}

async function saveDownload(download: Download, targetPath: string): Promise<Buffer> {
  await download.saveAs(targetPath);
  return fs.readFile(targetPath);
}

test('CSV preview classifies conflicts, lets the user choose per row, merges quantity only and reports errors', async ({
  page,
}, testInfo) => {
  await openDataPage(page);
  const csvPath = testInfo.outputPath('import-a.csv');
  const csv = buildCsv([
    {
      code: 'R-0402-10K',
      name: '10kΩ 贴片电阻（补货）',
      category: '电阻',
      pkg: '0402',
      qty: '20',
      unit: '个',
      loc: 'A柜-3层-2盒',
      min: '100',
      source: '采购A',
      remark: '补货备注',
      resistance: '10kΩ',
      tolerance: '±1%',
      power: '0.0625W',
    },
    {
      code: 'C-NEW-100N',
      name: '100nF 贴片电容（新编码）',
      category: '电容',
      pkg: '0603',
      qty: '15',
      unit: '个',
      loc: 'B柜-1层-5盒',
      min: '90',
      source: '采购B',
      remark: '新编码备注',
      capacitance: '100nF',
      voltage: '50V',
      dielectric: 'X7R',
    },
    {
      code: 'C-NEW-10U',
      name: '10µF 贴片电容（待合并）',
      category: '电容',
      pkg: '0805',
      qty: '2',
      unit: '盘',
      loc: 'B柜-1层-2盒',
      min: '2',
      source: '采购C',
      remark: '合并测试',
      capacitance: '10µF',
      voltage: '25V',
      dielectric: 'X5R',
    },
    {
      code: 'R-0402-100R',
      name: '100Ω 新电阻',
      category: '电阻',
      pkg: '0402',
      qty: '8',
      unit: '个',
      loc: 'A柜-2层-3盒',
      min: '5',
      source: '采购D',
      remark: '新增测试',
      resistance: '100Ω',
      tolerance: '±1%',
      power: '0.063W',
    },
    {
      name: '缺少编码的物料',
      category: '其他',
      pkg: '直插',
      qty: '1',
      unit: '个',
      loc: 'H柜',
      min: '0',
      source: '淘宝',
    },
    {
      code: 'C-WRONG-EXT',
      name: '错列电容',
      category: '电容',
      pkg: '0603',
      qty: '10',
      unit: '个',
      loc: 'I柜',
      min: '2',
      source: '采购E',
      remark: '错列测试',
      power: '0.1W',
      capacitance: '1uF',
      voltage: '50V',
      dielectric: 'X7R',
    },
  ]);
  await fs.writeFile(csvPath, `\uFEFF${csv}`, 'utf8');

  await page.getByTestId('csv-file-input').setInputFiles(csvPath);
  const dialog = page.getByTestId('import-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('import-preview')).toBeVisible({ timeout: 15_000 });

  const row2 = dialog.locator('[data-testid="import-row-2"]');
  const row3 = dialog.locator('[data-testid="import-row-3"]');
  const row4 = dialog.locator('[data-testid="import-row-4"]');
  const row5 = dialog.locator('[data-testid="import-row-5"]');
  const row6 = dialog.locator('[data-testid="import-row-6"]');
  const row7 = dialog.locator('[data-testid="import-row-7"]');
  await expect(row2).toHaveAttribute('data-conflict', 'same');
  await expect(row3).toHaveAttribute('data-conflict', 'spec');
  await expect(row4).toHaveAttribute('data-conflict', 'spec');
  await expect(row5).toHaveAttribute('data-conflict', 'none');
  await expect(row6).toHaveAttribute('data-conflict', 'invalid');
  await expect(row7).toHaveAttribute('data-conflict', 'invalid');
  await expect(row6).toContainText('请填写物料编码');
  await expect(row7).toContainText('功率');
  await expect(row7).toContainText('不属于电容类别');
  await expect(row2).toHaveAttribute('data-decision', 'merge');
  await expect(row3).toHaveAttribute('data-decision', 'merge');
  await expect(row4).toHaveAttribute('data-decision', 'merge');
  await expect(row5).toHaveAttribute('data-decision', 'create');
  await expect(row2.locator('.import-action-help')).toContainText('180 + 20 = 200 个');
  await expect(row4.locator('.import-action-help')).toContainText('6 + 2 = 8 盘');

  const summary = page.getByTestId('import-summary');
  await expect(summary).toContainText('将新增 1');
  await expect(summary).toContainText('合并 3');
  await expect(summary).toContainText('更新 0');
  await expect(summary).toContainText('有问题 2');
  await expect(page.getByTestId('commit-import')).toContainText('执行导入（4 条）');

  // Let the same-spec row with a new code be created separately instead of merging.
  await row3.locator('label.action-pill', { hasText: '新增一条' }).click();
  await expect(row3).toHaveAttribute('data-decision', 'create');
  await expect(summary).toContainText('将新增 2');
  await expect(summary).toContainText('合并 2');
  await expect(page.getByTestId('commit-import')).toContainText('执行导入（4 条）');

  await page.getByTestId('commit-import').click();
  const result = page.getByTestId('import-result');
  await expect(result).toBeVisible();
  await expect(result).toContainText('部分行未导入');
  await expect(result.locator('.result-stat.is-created strong')).toHaveText('2');
  await expect(result.locator('.result-stat.is-merged strong')).toHaveText('2');
  await expect(result.locator('.result-stat.is-updated strong')).toHaveText('0');
  await expect(result.locator('.result-stat.is-failed strong')).toHaveText('2');
  await expect(result.locator('.result-item', { hasText: '180 + 20 = 200 个' })).toContainText('已相加合并到 R-0402-10K');
  await expect(result.locator('.result-item', { hasText: 'C-NEW-100N' })).toContainText('已新增 15 个');
  await expect(result.locator('.result-item', { hasText: '6 + 2 = 8 盘' })).toContainText('已相加合并到 C-0805-10U');
  await expect(result.locator('.result-item.status-failed')).toHaveCount(2);

  await page.getByTestId('import-finish').click();
  await expect(dialog).not.toBeVisible();

  await navigateViaDrawer(page, 'all');
  await expect(page.getByTestId('material-card')).toHaveCount(11);

  // Merge adds quantity only; existing name, source, remark, threshold, and location remain.
  const tenK = card(page, 'R-0402-10K');
  await expect(tenK.getByTestId('stock-value')).toContainText('200');
  await expect(tenK).toContainText('10kΩ 贴片电阻');
  await expect(tenK).not.toContainText('（补货）');
  await expect(tenK).toContainText('购买来源：立创商城 C25804');
  await expect(tenK).not.toContainText('采购A');
  await expect(tenK.getByTestId('alert-badge')).toHaveCount(0);
  await expect(tenK.locator('.meta-chip', { hasText: 'A柜-3层-2盒' })).toBeVisible();

  const newCap = card(page, 'C-NEW-100N');
  await expect(newCap).toBeVisible();
  await expect(newCap.getByTestId('stock-value')).toContainText('15');
  await expect(newCap).toContainText('购买来源：采购B');
  await expect(newCap.locator('.card-specs')).toHaveText('100nF · 50V · X7R');
  await expect(newCap).toHaveAttribute('data-low', 'true');

  const cap = card(page, 'C-0603-100N');
  await expect(cap.getByTestId('stock-value')).toContainText('85');
  await expect(cap).toContainText('购买来源：立创商城 C14663');
  await expect(cap).toHaveAttribute('data-low', 'true');
  await expect(card(page, 'R-0402-10K-NEW')).toHaveCount(0);
  await expect(card(page, 'C-NEW-10U')).toHaveCount(0);
  const tenMicro = card(page, 'C-0805-10U');
  await expect(tenMicro.getByTestId('stock-value')).toContainText('8');
  await expect(tenMicro.getByTestId('stock-value')).toContainText('盘');
  await expect(tenMicro).toContainText('购买来源：立创商城 C15850');
  await expect(tenMicro).toHaveAttribute('data-low', 'false');

  const hundredOhm = card(page, 'R-0402-100R');
  await expect(hundredOhm.getByTestId('stock-value')).toContainText('8');
  await expect(hundredOhm).toHaveAttribute('data-low', 'false');
  await expect(card(page, 'C-WRONG-EXT')).toHaveCount(0);
  await expect(page.getByText('缺少编码的物料')).toHaveCount(0);
  await expect(lowCards(page)).toHaveCount(4);

  await cap.locator('.card-title-button').click();
  await expect(page.locator('#material-field-remark')).toHaveValue('电源去耦，料盘分装');
  await expect(page.locator('#material-field-minStock')).toHaveValue('100');
  await expect(page.locator('#material-field-location')).toHaveValue('B柜-1层-4盒');
  await page.getByTestId('material-form-dialog').getByRole('button', { name: '取消' }).click();
});

test('bulk actions, skip/restore, update by code and merge into three different targets', async ({ page }, testInfo) => {
  await openDataPage(page);
  const csvPath = testInfo.outputPath('import-b.csv');
  const csv = buildCsv([
    {
      code: 'R-0603-4K7',
      name: '5.1kΩ 贴片电阻（已更新）',
      category: '电阻',
      pkg: '0603',
      qty: '70',
      unit: '个',
      loc: 'A柜-3层-1盒',
      min: '60',
      source: '新供应商',
      remark: '更新备注',
      resistance: '5.1kΩ',
      tolerance: '±1%',
      power: '0.1W',
    },
    {
      code: 'R-NEW-10K',
      name: '10kΩ 合并入库',
      category: '电阻',
      pkg: '0402',
      qty: '4',
      unit: '个',
      loc: '新位置',
      min: '50',
      source: '采购X',
      remark: '备注X',
      resistance: '10kΩ',
      tolerance: '±1%',
      power: '0.0625W',
    },
    {
      code: 'C-NEW-100N',
      name: '100nF 合并入库',
      category: '电容',
      pkg: '0603',
      qty: '5',
      unit: '个',
      loc: '新位置',
      min: '100',
      source: '采购Y',
      remark: '备注Y',
      capacitance: '100nF',
      voltage: '50V',
      dielectric: 'X7R',
    },
    {
      code: 'C-NEW-10U',
      name: '10µF 合并整盘',
      category: '电容',
      pkg: '0805',
      qty: '2',
      unit: '盘',
      loc: '新位置',
      min: '2',
      source: '采购Z',
      remark: '备注Z',
      capacitance: '10µF',
      voltage: '25V',
      dielectric: 'X5R',
    },
    {
      code: 'R-NEW-22R',
      name: '22Ω 新电阻',
      category: '电阻',
      pkg: '0402',
      qty: '3',
      unit: '个',
      loc: 'K柜',
      min: '1',
      source: '淘宝',
      remark: '新建',
      resistance: '22Ω',
      tolerance: '±5%',
      power: '0.063W',
    },
  ]);
  await fs.writeFile(csvPath, `\uFEFF${csv}`, 'utf8');
  await page.getByTestId('csv-file-input').setInputFiles(csvPath);
  const dialog = page.getByTestId('import-dialog');
  await expect(page.getByTestId('import-preview')).toBeVisible({ timeout: 15_000 });
  await expect(dialog.locator('[data-testid="import-row-2"]')).toHaveAttribute('data-conflict', 'code');
  await expect(dialog.locator('[data-testid="import-row-3"]')).toHaveAttribute('data-conflict', 'spec');
  await expect(dialog.locator('[data-testid="import-row-4"]')).toHaveAttribute('data-conflict', 'spec');
  await expect(dialog.locator('[data-testid="import-row-5"]')).toHaveAttribute('data-conflict', 'spec');
  await expect(dialog.locator('[data-testid="import-row-6"]')).toHaveAttribute('data-conflict', 'none');

  const summary = page.getByTestId('import-summary');
  const commit = page.getByTestId('commit-import');
  await expect(dialog.locator('[data-testid="import-row-2"]')).toHaveAttribute('data-decision', 'update');
  await expect(summary).toContainText('将新增 1');
  await expect(summary).toContainText('合并 3');
  await expect(summary).toContainText('更新 1');
  await expect(commit).toContainText('执行导入（5 条）');

  await dialog.getByRole('button', { name: '全部跳过' }).click();
  await expect(summary).toContainText('将新增 0');
  await expect(summary).toContainText('合并 0');
  await expect(summary).toContainText('更新 0');
  await expect(summary).toContainText('跳过 5');
  await expect(commit).toBeDisabled();
  await expect(commit).toContainText('没有可执行变更');

  await dialog.getByRole('button', { name: '恢复推荐' }).click();
  await expect(summary).toContainText('将新增 1');
  await expect(summary).toContainText('合并 3');
  await expect(summary).toContainText('更新 1');
  await expect(commit).toContainText('执行导入（5 条）');

  // Per-row skip, then bulk "规格命中 → 合并" brings the recommended merge back.
  const row4 = dialog.locator('[data-testid="import-row-4"]');
  await row4.locator('label.action-pill', { hasText: '跳过' }).click();
  await expect(row4).toHaveAttribute('data-decision', 'skip');
  await expect(summary).toContainText('合并 2');
  await expect(summary).toContainText('跳过 1');
  await expect(commit).toContainText('执行导入（4 条）');
  await dialog.getByRole('button', { name: /规格命中/ }).click();
  await expect(row4).toHaveAttribute('data-decision', 'merge');
  await expect(summary).toContainText('合并 3');
  await expect(commit).toContainText('执行导入（5 条）');

  await commit.click();
  const result = page.getByTestId('import-result');
  await expect(result).toBeVisible();
  await expect(result.locator('.result-stat.is-created strong')).toHaveText('1');
  await expect(result.locator('.result-stat.is-merged strong')).toHaveText('3');
  await expect(result.locator('.result-stat.is-updated strong')).toHaveText('1');
  await expect(result.locator('.result-stat.is-skipped strong')).toHaveText('0');
  await expect(result.locator('.result-stat.is-failed strong')).toHaveText('0');
  await expect(result.locator('.result-item', { hasText: '已用 CSV 数据更新' })).toContainText('数量为 70 个');
  await expect(result.locator('.result-item', { hasText: '180 + 4 = 184 个' })).toBeVisible();
  await expect(result.locator('.result-item', { hasText: '85 + 5 = 90 个' })).toBeVisible();
  await expect(result.locator('.result-item', { hasText: '6 + 2 = 8 盘' })).toBeVisible();
  await expect(result.locator('.result-item', { hasText: 'R-NEW-22R' })).toContainText('已新增 3 个');
  await page.getByTestId('import-finish').click();
  await expect(dialog).not.toBeVisible();

  await navigateViaDrawer(page, 'all');
  await expect(page.getByTestId('material-card')).toHaveCount(10);

  const updated = card(page, 'R-0603-4K7');
  await expect(updated).toContainText('5.1kΩ 贴片电阻（已更新）');
  await expect(updated.locator('.card-specs')).toHaveText('5.1kΩ · ±1% · 0.1W');
  await expect(updated.getByTestId('stock-value')).toContainText('70');
  await expect(updated).toContainText('购买来源：新供应商');
  await expect(updated).toHaveAttribute('data-low', 'false');
  await expect(updated).not.toContainText('4.7kΩ');
  await expect(updated).not.toContainText('拆机');

  await expect(card(page, 'R-0402-10K').getByTestId('stock-value')).toContainText('184');
  await expect(card(page, 'C-0603-100N').getByTestId('stock-value')).toContainText('90');
  await expect(card(page, 'C-0603-100N')).toHaveAttribute('data-low', 'true');
  const tenMicro = card(page, 'C-0805-10U');
  await expect(tenMicro.getByTestId('stock-value')).toContainText('8');
  await expect(tenMicro.getByTestId('stock-value')).toContainText('盘');
  await expect(tenMicro).toHaveAttribute('data-low', 'false');
  const newResistor = card(page, 'R-NEW-22R');
  await expect(newResistor.getByTestId('stock-value')).toContainText('3');
  await expect(newResistor).toHaveAttribute('data-low', 'false');
  await expect(lowCards(page)).toHaveCount(2);
});

test('a merge and an update aimed at the same material cannot silently overwrite each other', async ({ page }, testInfo) => {
  await openDataPage(page);
  const csvPath = testInfo.outputPath('import-overlap.csv');
  const csv = buildCsv([
    {
      code: 'R-NEW-10K',
      name: '10kΩ 合并行',
      category: '电阻',
      pkg: '0402',
      qty: '4',
      unit: '个',
      loc: '新位置',
      min: '50',
      source: '采购X',
      resistance: '10kΩ',
      tolerance: '±1%',
      power: '0.0625W',
    },
    {
      code: 'R-0402-10K',
      name: '12kΩ 更新行',
      category: '电阻',
      pkg: '0402',
      qty: '50',
      unit: '个',
      loc: 'A柜-3层-2盒',
      min: '20',
      source: '更新来源',
      remark: '更新备注',
      resistance: '12kΩ',
      tolerance: '±1%',
      power: '0.0625W',
    },
  ]);
  await fs.writeFile(csvPath, `\uFEFF${csv}`, 'utf8');
  await page.getByTestId('csv-file-input').setInputFiles(csvPath);
  await expect(page.getByTestId('import-preview')).toBeVisible({ timeout: 15_000 });
  const dialog = page.getByTestId('import-dialog');
  await expect(dialog.locator('[data-testid="import-row-2"]')).toHaveAttribute('data-conflict', 'spec');
  await expect(dialog.locator('[data-testid="import-row-2"]')).toHaveAttribute('data-decision', 'merge');
  await expect(dialog.locator('[data-testid="import-row-3"]')).toHaveAttribute('data-conflict', 'code');
  await expect(dialog.locator('[data-testid="import-row-3"]')).toHaveAttribute('data-decision', 'update');
  await expect(page.getByTestId('import-summary')).toContainText('合并 1');
  await expect(page.getByTestId('import-summary')).toContainText('更新 1');

  await page.getByTestId('commit-import').click();
  const result = page.getByTestId('import-result');
  await expect(result).toBeVisible();
  await expect(result).toContainText('部分行未导入');
  await expect(result.locator('.result-stat.is-merged strong')).toHaveText('0');
  await expect(result.locator('.result-stat.is-updated strong')).toHaveText('1');
  await expect(result.locator('.result-stat.is-failed strong')).toHaveText('1');
  await expect(result.locator('.result-item.status-failed')).toContainText('另有更新行');
  await expect(result.locator('.result-item', { hasText: '已用 CSV 数据更新' })).toContainText('数量为 50 个');

  await page.getByTestId('import-finish').click();
  await expect(dialog).not.toBeVisible();
  await navigateViaDrawer(page, 'all');
  await expect(page.getByTestId('material-card')).toHaveCount(9);
  const updated = card(page, 'R-0402-10K');
  await expect(updated).toContainText('12kΩ 更新行');
  await expect(updated.locator('.card-specs')).toHaveText('12kΩ · ±1% · 0.0625W');
  await expect(updated.getByTestId('stock-value')).toContainText('50');
  await expect(updated).toContainText('购买来源：更新来源');
  await expect(card(page, 'R-NEW-10K')).toHaveCount(0);
});

test('template, CSV export, SQLite file export, JSON backup and restore replace the inventory', async ({ page }, testInfo) => {
  await openDataPage(page);

  const [templateDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('download-template').click(),
  ]);
  expect(templateDownload.suggestedFilename()).toBe('物料库-CSV模板.csv');
  const template = (await saveDownload(templateDownload, testInfo.outputPath('template.csv'))).toString('utf8').replace(/^\uFEFF/, '');
  expect(template.trim().split(/\r?\n/)).toEqual([CSV_HEADERS.join(',')]);

  const [csvDownload] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-csv').click()]);
  expect(csvDownload.suggestedFilename()).toMatch(/^物料库-\d{4}-\d{2}-\d{2}-\d{4}\.csv$/);
  const exportedCsv = (await saveDownload(csvDownload, testInfo.outputPath('inventory.csv'))).toString('utf8');
  expect(exportedCsv.startsWith('\uFEFF')).toBe(true);
  const csvLines = exportedCsv.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  expect(csvLines[0]).toBe(CSV_HEADERS.join(','));
  expect(csvLines).toHaveLength(10);
  expect(exportedCsv).toContain('R-0402-10K,10kΩ 贴片电阻,电阻,0402,180,个,A柜-3层-2盒,100,立创商城 C25804');
  expect(exportedCsv).toContain('U-ESP32-WROOM-32E,ESP32-WROOM-32E 无线模块,模块,SMD-38,12,个,C柜-2层-1盒,3,立创商城 C82899');

  const [sqliteDownload] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-sqlite').click()]);
  expect(sqliteDownload.suggestedFilename()).toMatch(/^物料库-\d{4}-\d{2}-\d{2}-\d{4}\.sqlite$/);
  const sqliteBytes = await saveDownload(sqliteDownload, testInfo.outputPath('inventory.sqlite'));
  expect(sqliteBytes.subarray(0, 16).toString('latin1')).toBe('SQLite format 3\u0000');
  expect(sqliteBytes.byteLength).toBeGreaterThan(4096);

  const [backupDownload] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-backup').click()]);
  expect(backupDownload.suggestedFilename()).toMatch(/^物料库备份-\d{4}-\d{2}-\d{2}-\d{4}\.json$/);
  const backupPath = testInfo.outputPath('backup.json');
  const backupBytes = await saveDownload(backupDownload, backupPath);
  const backup = JSON.parse(backupBytes.toString('utf8')) as {
    app: string;
    version: number;
    exportedAt: string;
    materials: Array<{ code: string; quantity: number; purchaseSource: string; [key: string]: unknown }>;
  };
  expect(backup.app).toBe('material-library');
  expect(backup.version).toBe(1);
  expect(backup.materials).toHaveLength(9);
  expect(backup.materials.find((item) => item.code === 'R-0402-10K')).toMatchObject({
    quantity: 180,
    purchaseSource: '立创商城 C25804',
  });

  // Change the database after taking the backup.
  await navigateViaDrawer(page, 'all');
  await saveSimpleMaterial(page, {
    code: 'TEMP-BACKUP',
    name: '临时测试物料',
    quantity: '1',
    unit: '个',
    minStock: '',
    category: 'other',
  });
  await searchFor(page, 'TEMP-BACKUP');
  await expect(card(page, 'TEMP-BACKUP')).toBeVisible();
  await expect(page.getByTestId('material-card')).toHaveCount(1);

  await navigateViaDrawer(page, 'data');
  await page.getByTestId('backup-file-input').setInputFiles(backupPath);
  const restoreDialog = page.getByTestId('restore-dialog');
  await expect(restoreDialog).toBeVisible();
  await expect(restoreDialog).toContainText('包含 9 条物料');
  await expect(restoreDialog).toContainText('替换当前全部 10 条物料');
  await restoreDialog.getByTestId('confirm-dialog-submit').click();
  await expect(restoreDialog).not.toBeVisible();
  await expect(page.locator('.toast')).toContainText('已从备份恢复 9 条物料');

  await navigateViaDrawer(page, 'all');
  await expect(page.getByTestId('material-card')).toHaveCount(9);
  await searchFor(page, 'TEMP-BACKUP');
  await expect(card(page, 'TEMP-BACKUP')).toHaveCount(0);
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await page.getByTestId('reset-all-filters').click();
  await expect(page.getByTestId('material-card')).toHaveCount(9);
  await expect(card(page, 'R-0402-10K').getByTestId('stock-value')).toContainText('180');
});
