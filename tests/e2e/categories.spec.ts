import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';
import { buildCsv, card, navigateViaDrawer, openApp, searchFor } from './helpers';

test('editable categories: add, rename, custom materials, CSV, backup, protected delete and persistence', async ({
  page,
}, testInfo) => {
  await openApp(page);
  const openManager = async () => {
    await page.getByTestId('manage-categories').click();
    const manager = page.getByTestId('category-manager-dialog');
    await expect(manager).toBeVisible();
    return manager;
  };

  let manager = await openManager();
  await expect(manager.locator('.category-item')).toHaveCount(4);
  await expect(manager.getByTestId('category-item-resistor')).toContainText('内置');
  await expect(manager.getByTestId('category-item-resistor')).toContainText('2 条物料');
  await expect(manager.getByTestId('category-delete-resistor')).toBeDisabled();

  // Duplicate names are rejected inline.
  await page.locator('#category-new-label').fill('电容');
  await page.getByTestId('add-category').click();
  await expect(page.locator('#category-add-error')).toContainText('分类名称已存在');

  await page.locator('#category-new-label').fill('二极管');
  await page.getByTestId('add-category').click();
  let diodeItem = manager.locator('.category-item', { hasText: '二极管' });
  await expect(diodeItem).toHaveCount(1);
  await expect(diodeItem).toContainText('暂无物料');
  await expect(diodeItem.locator('.category-builtin-badge')).toHaveCount(0);
  await expect(manager.locator('.category-item')).toHaveCount(5);
  await manager.getByTestId('category-manager-done').click();
  await expect(manager).not.toBeVisible();

  const diodeChip = page.locator('.category-chip', { hasText: '二极管' });
  await expect(diodeChip).toHaveCount(1);
  await expect(diodeChip.locator('.category-chip-count')).toHaveText('0');

  // A newly added category is immediately selectable in the add form and has no exclusive fields.
  await page.getByTestId('fab-add').click();
  const form = page.getByTestId('material-form-dialog');
  await expect(form).toBeVisible();
  await page.locator('#material-field-code').fill('D-1N4148');
  await page.locator('#material-field-name').fill('1N4148 开关二极管');
  await form.getByRole('button', { name: '二极管', exact: true }).click();
  await expect(form.locator('#material-field-resistance')).toHaveCount(0);
  await expect(form).toContainText('“二极管”类别没有专属扩展字段');
  await page.locator('#material-field-package').fill('SOD-123');
  await page.locator('#material-field-quantity').fill('25');
  await page.locator('#material-field-location').fill('F柜-1层-1盒');
  await page.locator('#material-field-minStock').fill('30');
  await page.locator('#material-field-remark').fill('开关二极管');
  await page.getByTestId('save-material').click();
  await expect(form).not.toBeVisible();
  await searchFor(page, 'D-1N4148');
  const diodeCard = card(page, 'D-1N4148');
  await expect(diodeCard).toBeVisible();
  await expect(diodeCard.locator('.category-badge')).toHaveText('二极管');
  await expect(diodeCard.locator('.category-badge')).toHaveClass(/tone-(teal|rose|olive|slate|gold|plum)/);
  await expect(diodeCard).toHaveAttribute('data-low', 'true');

  await page.getByTestId('reset-all-filters').click();
  await expect(diodeChip.locator('.category-chip-count')).toHaveText('1');
  await diodeChip.click();
  await expect(page.getByTestId('material-card')).toHaveCount(1);
  await expect(card(page, 'D-1N4148')).toBeVisible();
  await page.getByTestId('category-chip-all').click();
  await expect(page.getByTestId('material-card')).toHaveCount(10);

  // Rename the custom category while it is in use: key stays stable, labels update everywhere, delete is blocked.
  manager = await openManager();
  diodeItem = manager.locator('.category-item', { hasText: '二极管' });
  await diodeItem.getByRole('button', { name: /^重命名/ }).click();
  const editingItem = manager.locator('.category-item.is-editing');
  const renameInput = editingItem.locator('.category-edit-input');
  await expect(renameInput).toHaveValue('二极管');
  await renameInput.fill('半导体');
  await editingItem.getByRole('button', { name: '保存', exact: true }).click();
  diodeItem = manager.locator('.category-item', { hasText: '半导体' });
  await expect(diodeItem).toContainText('半导体');
  await expect(diodeItem).toContainText('1 条物料');
  await expect(diodeItem.getByRole('button', { name: /^删除/ })).toBeDisabled();
  await manager.getByTestId('category-manager-done').click();
  await expect(manager).not.toBeVisible();

  await expect(card(page, 'D-1N4148').locator('.category-badge')).toHaveText('半导体');
  const semiChip = page.locator('.category-chip', { hasText: '半导体' });
  await expect(semiChip).toHaveCount(1);
  await searchFor(page, 'D-1N4148');
  await expect(card(page, 'D-1N4148').locator('.category-badge')).toHaveText('半导体');
  await page.getByTestId('reset-all-filters').click();

  await page.reload();
  await expect(card(page, 'D-1N4148')).toBeVisible({ timeout: 30_000 });
  await expect(card(page, 'D-1N4148').locator('.category-badge')).toHaveText('半导体');
  await expect(page.locator('.category-chip', { hasText: '半导体' })).toHaveCount(1);
  await expect(page.locator('.category-chip', { hasText: '二极管' })).toHaveCount(0);

  // CSV import resolves the current custom label and stores the generated key.
  await navigateViaDrawer(page, 'data');
  await expect(page.getByTestId('choose-csv')).toBeVisible();
  const csvPath = testInfo.outputPath('custom-category.csv');
  await fs.writeFile(
    csvPath,
    `\uFEFF${buildCsv([
      {
        code: 'D-1N4007',
        name: '1N4007 整流二极管',
        category: '半导体',
        pkg: 'SOD-123',
        qty: '10',
        unit: '个',
        loc: 'F柜-1层-1盒',
        min: '5',
        source: '淘宝',
      },
    ])}`,
    'utf8',
  );
  await page.getByTestId('csv-file-input').setInputFiles(csvPath);
  const importDialog = page.getByTestId('import-dialog');
  await expect(page.getByTestId('import-preview')).toBeVisible({ timeout: 15_000 });
  const importRow = importDialog.locator('[data-testid="import-row-2"]');
  await expect(importRow).toHaveAttribute('data-conflict', 'none');
  await expect(importRow).toContainText('半导体');
  await expect(importRow).not.toContainText('数据有误');
  await page.getByTestId('commit-import').click();
  const importResult = page.getByTestId('import-result');
  await expect(importResult).toBeVisible();
  await expect(importResult).toContainText('导入完成');
  await expect(importResult.locator('.result-stat.is-created strong')).toHaveText('1');
  await expect(importResult.locator('.result-stat.is-failed strong')).toHaveText('0');
  await page.getByTestId('import-finish').click();
  await expect(importDialog).not.toBeVisible();

  await navigateViaDrawer(page, 'all');
  await expect(page.getByTestId('material-card')).toHaveCount(11);
  await expect(card(page, 'D-1N4007').locator('.category-badge')).toHaveText('半导体');
  await expect(page.locator('.category-chip', { hasText: '半导体' }).locator('.category-chip-count')).toHaveText('2');

  // CSV export and JSON backup use the current label and include the category definitions.
  await navigateViaDrawer(page, 'data');
  const [csvDownload] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-csv').click()]);
  const csvFile = testInfo.outputPath('custom-export.csv');
  await csvDownload.saveAs(csvFile);
  const exportedCsv = (await fs.readFile(csvFile, 'utf8')).replace(/^\uFEFF/, '');
  expect(exportedCsv).toContain('D-1N4148,1N4148 开关二极管,半导体,SOD-123,25,个,F柜-1层-1盒,30,,开关二极管');
  expect(exportedCsv).toContain('D-1N4007,1N4007 整流二极管,半导体,SOD-123,10,个,F柜-1层-1盒,5,淘宝');

  const [backupDownload] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-backup').click()]);
  const backupFile = testInfo.outputPath('custom-backup.json');
  await backupDownload.saveAs(backupFile);
  const backup = JSON.parse(await fs.readFile(backupFile, 'utf8')) as {
    categories: Array<{ key: string; label: string; builtin: boolean }>;
    materials: Array<{ code: string; category: string }>;
  };
  expect(backup.categories).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ key: 'resistor', label: '电阻' }),
      expect.objectContaining({ label: '半导体', builtin: false }),
    ]),
  );
  expect(backup.materials.find((item) => item.code === 'D-1N4148')?.category).toMatch(/^c_/);

  // Reassign both materials to 其他; the custom category now has no users and can be deleted.
  await navigateViaDrawer(page, 'all');
  for (const code of ['D-1N4148', 'D-1N4007']) {
    await card(page, code).locator('.card-title-button').click();
    await expect(form).toBeVisible();
    await form.getByRole('button', { name: '其他', exact: true }).click();
    await page.getByTestId('save-material').click();
    await expect(form).not.toBeVisible();
    await expect(card(page, code).locator('.category-badge')).toHaveText('其他');
  }

  manager = await openManager();
  const unusedItem = manager.locator('.category-item', { hasText: '半导体' });
  await expect(unusedItem).toContainText('暂无物料');
  await expect(unusedItem.getByRole('button', { name: /^删除/ })).toBeEnabled();
  await unusedItem.getByRole('button', { name: /^删除/ }).click();
  await expect(manager.locator('.category-item', { hasText: '半导体' })).toHaveCount(0);
  await expect(manager.locator('.category-item')).toHaveCount(4);

  // Built-in categories can be renamed, but duplicate names are rejected and they cannot be deleted.
  await manager.getByTestId('category-rename-resistor').click();
  const builtinRename = manager.getByTestId('category-rename-input-resistor');
  await builtinRename.fill('电阻器');
  await manager.getByTestId('category-rename-save-resistor').click();
  await expect(manager.getByTestId('category-item-resistor')).toContainText('电阻器');
  await expect(manager.getByTestId('category-delete-resistor')).toBeDisabled();

  await manager.getByTestId('category-rename-capacitor').click();
  await manager.getByTestId('category-rename-input-capacitor').fill('电阻器');
  await manager.getByTestId('category-rename-save-capacitor').click();
  await expect(manager.locator('.category-item.is-editing .field-error')).toContainText('分类名称已存在');
  await manager.locator('.category-item.is-editing').getByRole('button', { name: '取消', exact: true }).click();
  await manager.getByTestId('category-manager-done').click();
  await expect(manager).not.toBeVisible();

  await expect(page.getByTestId('category-chip-resistor')).toContainText('电阻器');
  await expect(page.locator('.category-chip', { hasText: '半导体' })).toHaveCount(0);
  await expect(card(page, 'R-0402-10K').locator('.category-badge')).toHaveText('电阻器');
  await expect(card(page, 'D-1N4148').locator('.category-badge')).toHaveText('其他');

  await page.reload();
  await expect(card(page, 'R-0402-10K')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('category-chip-resistor')).toContainText('电阻器');
  await expect(card(page, 'R-0402-10K').locator('.category-badge')).toHaveText('电阻器');
  await expect(page.locator('.category-chip', { hasText: '半导体' })).toHaveCount(0);
  await expect(page.locator('.category-chip', { hasText: '二极管' })).toHaveCount(0);

  // Legacy CSVs that still say “电阻” continue to import as the renamed built-in resistor category.
  await navigateViaDrawer(page, 'data');
  const legacyPath = testInfo.outputPath('legacy-label.csv');
  await fs.writeFile(
    legacyPath,
    `\uFEFF${buildCsv([
      {
        code: 'R-LEGACY-LABEL',
        name: '兼容旧类别名的电阻',
        category: '电阻',
        pkg: '0402',
        qty: '3',
        unit: '个',
        loc: 'A柜',
        min: '1',
        resistance: '1kΩ',
        tolerance: '±1%',
        power: '0.063W',
      },
    ])}`,
    'utf8',
  );
  await page.getByTestId('csv-file-input').setInputFiles(legacyPath);
  await expect(page.getByTestId('import-preview')).toBeVisible({ timeout: 15_000 });
  const legacyRow = importDialog.locator('[data-testid="import-row-2"]');
  await expect(legacyRow).toHaveAttribute('data-conflict', 'none');
  await expect(legacyRow).toContainText('电阻器');
  await page.getByTestId('commit-import').click();
  await expect(page.getByTestId('import-result')).toContainText('导入完成');
  await page.getByTestId('import-finish').click();
  await navigateViaDrawer(page, 'all');
  await expect(card(page, 'R-LEGACY-LABEL').locator('.category-badge')).toHaveText('电阻器');
  await expect(card(page, 'R-LEGACY-LABEL').locator('.card-specs')).toHaveText('1kΩ · ±1% · 0.063W');

  // Restoring the earlier backup restores both custom categories and material assignments.
  await navigateViaDrawer(page, 'data');
  await expect(page.getByTestId('choose-csv')).toBeVisible();
  await page.getByTestId('backup-file-input').setInputFiles(backupFile);
  const restoreDialog = page.getByTestId('restore-dialog');
  await expect(restoreDialog).toBeVisible();
  await expect(restoreDialog).toContainText('包含 11 条物料');
  await expect(restoreDialog).toContainText('替换当前全部 12 条物料');
  await restoreDialog.getByTestId('confirm-dialog-submit').click();
  await expect(restoreDialog).not.toBeVisible();
  await expect(page.locator('.toast')).toContainText('已从备份恢复 11 条物料');
  await navigateViaDrawer(page, 'all');
  await expect(page.getByTestId('material-card')).toHaveCount(11);
  await expect(page.locator('.category-chip', { hasText: '半导体' }).locator('.category-chip-count')).toHaveText('2');
  await expect(page.getByTestId('category-chip-resistor')).toContainText('电阻');
  await expect(page.getByTestId('category-chip-resistor')).not.toContainText('电阻器');
  await expect(page.locator('.category-chip', { hasText: '电阻器' })).toHaveCount(0);
  await expect(card(page, 'D-1N4148').locator('.category-badge')).toHaveText('半导体');
  await expect(card(page, 'R-LEGACY-LABEL')).toHaveCount(0);
  await page.reload();
  await expect(card(page, 'R-0402-10K')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('material-card')).toHaveCount(11);
  await expect(page.locator('.category-chip', { hasText: '半导体' })).toHaveCount(1);
});
