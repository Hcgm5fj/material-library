import { expect, test } from '@playwright/test';
import { card, lowCards, navigateViaDrawer, openApp, saveSimpleMaterial, searchFor } from './helpers';

test('seeded inventory shows all nine samples, latest low-stock badges and keyword search', async ({ page }) => {
  await openApp(page);

  await expect(page.getByTestId('material-card')).toHaveCount(9);
  await expect(lowCards(page)).toHaveCount(3);
  expect((await lowCards(page).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-code')))).sort()).toEqual(
    ['C-0603-100N', 'O-TERM-2P-508', 'R-0603-4K7'].sort(),
  );
  await expect(page.getByTestId('alert-banner')).toContainText('3 种物料需要补货');
  await expect(card(page, 'R-0402-10K')).toContainText('10kΩ 贴片电阻');
  await expect(card(page, 'R-0402-10K')).toContainText('10kΩ · ±1% · 0.0625W');
  await expect(card(page, 'C-0603-100N')).toContainText('100nF · 50V · X7R');
  await expect(card(page, 'U-ESP32-WROOM-32E')).toContainText('ESP32-WROOM-32E · 3.3V · Wi-Fi + BLE');
  await expect(card(page, 'R-0402-10K')).toHaveAttribute('data-low', 'false');
  await expect(card(page, 'R-0603-4K7')).toHaveAttribute('data-low', 'true');

  await searchFor(page, 'esp32');
  await expect(page.getByTestId('material-card')).toHaveCount(1);
  await expect(card(page, 'U-ESP32-WROOM-32E')).toBeVisible();

  await searchFor(page, 'c-0603');
  await expect(page.getByTestId('material-card')).toHaveCount(1);
  await expect(card(page, 'C-0603-100N')).toBeVisible();

  await searchFor(page, '完全不存在的东西');
  await expect(page.getByTestId('material-card')).toHaveCount(0);
  await expect(page.getByTestId('empty-state')).toContainText('没有找到符合条件的物料');
  await page.getByTestId('reset-all-filters').click();
  await expect(page.getByTestId('material-card')).toHaveCount(9);
});

test('category chips, alert view, combined modal filters and reset all work together', async ({ page }) => {
  await openApp(page);

  await page.getByTestId('alert-banner').click();
  await expect(page.getByTestId('material-card')).toHaveCount(3);
  await expect(page.getByTestId('result-summary')).toContainText('找到 3 条');
  await expect(page.locator('.filter-chip')).toContainText('只看库存预警');

  await navigateViaDrawer(page, 'all');
  await expect(page.getByTestId('material-card')).toHaveCount(9);
  await page.getByTestId('category-chip-capacitor').click();
  await expect(page.getByTestId('material-card')).toHaveCount(2);
  await expect(page.locator('.cat-capacitor')).toHaveCount(2);

  await page.getByTestId('open-filters').click();
  const filterDialog = page.getByTestId('filter-dialog');
  await expect(filterDialog).toBeVisible();
  await page.locator('#filter-package').selectOption('0603');
  await page.locator('#filter-location').selectOption('B柜-1层-4盒');
  await page.getByTestId('filter-apply').click();
  await expect(filterDialog).not.toBeVisible();
  await expect(page.getByTestId('material-card')).toHaveCount(1);
  await expect(card(page, 'C-0603-100N')).toBeVisible();
  await expect(page.getByTestId('open-filters')).toContainText('2');
  await expect(page.locator('.filter-chip')).toHaveText(['封装 · 0603', '位置 · B柜-1层-4盒']);

  await page.locator('.filter-chip', { hasText: '封装 · 0603' }).click();
  await expect(page.getByTestId('material-card')).toHaveCount(1);
  await page.locator('.filter-chip', { hasText: '位置 · B柜-1层-4盒' }).click();
  await expect(page.getByTestId('material-card')).toHaveCount(2);

  await page.getByTestId('open-filters').click();
  await page.getByRole('checkbox', { name: /只看库存预警/ }).check();
  await page.getByTestId('filter-apply').click();
  await expect(page.getByTestId('material-card')).toHaveCount(1);
  await expect(card(page, 'C-0603-100N')).toBeVisible();

  await page.getByTestId('reset-all-filters').click();
  await expect(page.getByTestId('material-card')).toHaveCount(9);
  await expect(page.locator('.filter-chip')).toHaveCount(0);
  await expect(page.getByTestId('category-chip-all')).toHaveAttribute('aria-pressed', 'true');
});

test('alert highlights quantity <= threshold, quick stock changes and reload persistence', async ({ page }) => {
  await openApp(page);

  const resistorCard = card(page, 'R-0603-4K7');
  await resistorCard.locator('.card-title-button').click();
  await expect(page.getByTestId('material-form-dialog')).toBeVisible();
  await page.locator('#material-field-quantity').fill('50');
  await page.getByTestId('save-material').click();
  await expect(page.getByTestId('material-form-dialog')).not.toBeVisible();
  await expect(card(page, 'R-0603-4K7').getByTestId('stock-value')).toContainText('50');
  await expect(card(page, 'R-0603-4K7')).toHaveAttribute('data-low', 'true');
  await expect(card(page, 'R-0603-4K7').getByTestId('alert-badge')).toBeVisible();

  await card(page, 'R-0603-4K7').locator('.card-title-button').click();
  await page.locator('#material-field-quantity').fill('51');
  await page.getByTestId('save-material').click();
  await expect(page.getByTestId('material-form-dialog')).not.toBeVisible();
  await expect(card(page, 'R-0603-4K7').getByTestId('stock-value')).toContainText('51');
  await expect(card(page, 'R-0603-4K7')).toHaveAttribute('data-low', 'false');
  await expect(card(page, 'R-0603-4K7').getByTestId('alert-badge')).toHaveCount(0);
  await expect(page.getByTestId('alert-banner')).toContainText('2 种物料需要补货');

  const capacitorCard = card(page, 'C-0603-100N');
  await capacitorCard.getByRole('button', { name: '100nF 贴片电容 库存加 1' }).click();
  await expect(card(page, 'C-0603-100N').getByTestId('stock-value')).toContainText('86');
  await expect(card(page, 'C-0603-100N')).toHaveAttribute('data-low', 'true');
  await expect(page.locator('.toast')).toContainText('入库 +1');

  await expect(
    card(page, 'O-TERM-2P-508').getByRole('button', { name: '2P 5.08mm 螺钉接线端子 库存减 1' }),
  ).toBeDisabled();

  await page.reload();
  await expect(page.getByTestId('material-card').first()).toBeVisible({ timeout: 30_000 });
  await expect(card(page, 'R-0603-4K7').getByTestId('stock-value')).toContainText('51');
  await expect(card(page, 'R-0603-4K7')).toHaveAttribute('data-low', 'false');
  await expect(card(page, 'C-0603-100N').getByTestId('stock-value')).toContainText('86');
  await expect(card(page, 'C-0603-100N')).toHaveAttribute('data-low', 'true');
});

test('add validation, unique codes, dynamic category fields, edit and delete', async ({ page }) => {
  await openApp(page);

  await page.getByTestId('fab-add').click();
  const formDialog = page.getByTestId('material-form-dialog');
  await expect(formDialog).toBeVisible();
  await page.getByTestId('save-material').click();
  await expect(page.locator('#material-field-code')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#material-field-name')).toHaveAttribute('aria-invalid', 'true');
  await expect(formDialog).toContainText('请检查标记的字段后再保存');
  await expect(formDialog).toBeVisible();

  await page.locator('#material-field-code').fill('R-TEST-100');
  await page.locator('#material-field-name').fill('100Ω 测试电阻');
  await expect(page.locator('#material-field-resistance')).toBeVisible();
  await page.locator('#material-field-resistance').fill('100Ω');
  await page.locator('#material-field-tolerance').fill('±5%');
  await page.locator('#material-field-power').fill('0.125W');
  await page.getByRole('button', { name: '0603', exact: true }).click();
  await page.locator('#material-field-location').fill('测试柜-1层');
  await page.locator('#material-field-quantity').fill('5');
  await page.locator('#material-field-minStock').fill('5');
  await page.locator('#material-field-purchaseSource').fill('测试来源');
  await page.locator('#material-field-remark').fill('用于端到端测试');
  await page.getByTestId('save-material').click();
  await expect(formDialog).not.toBeVisible();
  await searchFor(page, 'R-TEST-100');
  await expect(card(page, 'R-TEST-100')).toBeVisible();
  await expect(card(page, 'R-TEST-100')).toContainText('100Ω · ±5% · 0.125W');
  await expect(card(page, 'R-TEST-100')).toContainText('测试柜-1层');
  await expect(card(page, 'R-TEST-100')).toContainText('购买来源：测试来源');
  await expect(card(page, 'R-TEST-100')).toHaveAttribute('data-low', 'true');

  // Unique code is checked case-insensitively, and the dialog stays open with the error inline.
  await page.getByTestId('fab-add').click();
  await page.locator('#material-field-code').fill('r-0402-10k');
  await page.locator('#material-field-name').fill('重复编码的物料');
  await page.getByTestId('save-material').click();
  await expect(page.locator('#material-field-code')).toHaveAttribute('aria-invalid', 'true');
  await expect(formDialog).toContainText('物料编码已存在');
  await formDialog.getByRole('button', { name: '取消' }).click();
  await expect(formDialog).not.toBeVisible();

  // Switching from resistor to capacitor removes the old extension inputs and values.
  await card(page, 'R-TEST-100').locator('.card-title-button').click();
  await expect(formDialog).toContainText('编辑物料');
  await page.getByTestId('form-category-capacitor').click();
  await expect(page.locator('#material-field-resistance')).toHaveCount(0);
  await expect(page.locator('#material-field-tolerance')).toHaveCount(0);
  await expect(page.locator('#material-field-power')).toHaveCount(0);
  await expect(page.locator('#material-field-capacitance')).toBeVisible();
  await page.locator('#material-field-capacitance').fill('1uF');
  await page.locator('#material-field-voltage').fill('25V');
  await page.locator('#material-field-dielectric').fill('C0G');
  await page.getByTestId('save-material').click();
  await expect(formDialog).not.toBeVisible();
  await expect(card(page, 'R-TEST-100').locator('.card-specs')).toHaveText('1uF · 25V · C0G');
  await expect(card(page, 'R-TEST-100').locator('.cat-capacitor')).toBeVisible();

  // Reopening after the capacitor save shows no stale resistor values when switching back.
  await card(page, 'R-TEST-100').locator('.card-title-button').click();
  await page.getByTestId('form-category-resistor').click();
  await expect(page.locator('#material-field-resistance')).toHaveValue('');
  await page.locator('#material-field-resistance').fill('220Ω');
  await page.locator('#material-field-code').fill('R-TEST-101');
  await page.getByTestId('save-material').click();
  await expect(formDialog).not.toBeVisible();
  await searchFor(page, 'R-TEST-101');
  await expect(card(page, 'R-TEST-101')).toBeVisible();
  await expect(card(page, 'R-TEST-101').locator('.card-specs')).toHaveText('220Ω');

  const deleteCard = card(page, 'R-TEST-101');
  await deleteCard.getByRole('button', { name: /^删除 / }).click();
  const deleteDialog = page.getByTestId('delete-dialog');
  await expect(deleteDialog).toBeVisible();
  await expect(deleteDialog).toContainText('删除后无法撤销');
  await deleteDialog.getByRole('button', { name: '取消' }).click();
  await expect(deleteDialog).not.toBeVisible();
  await expect(card(page, 'R-TEST-101')).toBeVisible();

  await card(page, 'R-TEST-101').getByRole('button', { name: /^删除 / }).click();
  await page.getByTestId('confirm-dialog-submit').click();
  await expect(deleteDialog).not.toBeVisible();
  await expect(page.locator('.toast')).toContainText('已删除');
  await expect(card(page, 'R-TEST-101')).toHaveCount(0);
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await page.getByTestId('reset-all-filters').click();
  await expect(page.getByTestId('material-card')).toHaveCount(9);
});

test('blank minimum threshold never highlights even at zero stock', async ({ page }) => {
  await openApp(page);
  await saveSimpleMaterial(page, {
    code: 'O-NO-ALERT',
    name: '无预警值耗材',
    quantity: '0',
    unit: '个',
    minStock: '',
    category: 'other',
    packageName: '耗材',
  });
  await searchFor(page, 'O-NO-ALERT');
  await expect(card(page, 'O-NO-ALERT')).toBeVisible();
  await expect(card(page, 'O-NO-ALERT')).toHaveAttribute('data-low', 'false');
  await expect(card(page, 'O-NO-ALERT').getByTestId('alert-badge')).toHaveCount(0);
  await expect(card(page, 'O-NO-ALERT')).toContainText('未设预警');
  await expect(card(page, 'O-NO-ALERT')).toContainText('0');
});

test('thumbnail/detail view switch behaves like a file manager and the choice is remembered', async ({ page }) => {
  await openApp(page);
  const grid = page.getByTestId('materials-grid');
  await expect(grid).toHaveAttribute('data-view', 'detail');
  await expect(page.getByTestId('view-detail')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.card-title-button')).toHaveCount(9);
  await expect(page.locator('.material-thumb')).toHaveCount(0);

  await page.getByTestId('view-thumbnail').click();
  await expect(grid).toHaveAttribute('data-view', 'thumbnail');
  await expect(page.getByTestId('view-thumbnail')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('view-detail')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.material-thumb')).toHaveCount(9);
  await expect(page.locator('.card-title-button')).toHaveCount(0);
  await expect(lowCards(page)).toHaveCount(3);

  const tenK = card(page, 'R-0402-10K');
  await expect(tenK).toContainText('10kΩ 贴片电阻');
  await expect(tenK.locator('.thumb-spec')).toHaveText('10kΩ · ±1% · 0.0625W');
  await expect(tenK.locator('.thumb-stock')).toContainText('180');
  await expect(tenK.locator('.thumb-stock')).toContainText('个');
  await expect(tenK.locator('.thumb-place')).toContainText('A柜-3层-2盒');
  await expect(tenK.locator('.thumb-code')).toHaveText('R-0402-10K');
  await expect(card(page, 'R-0603-4K7').locator('.thumb-warn')).toContainText('预警');

  // On a phone viewport the compact tiles are laid out as two columns.
  const firstBox = await page.getByTestId('material-card').nth(0).boundingBox();
  const secondBox = await page.getByTestId('material-card').nth(1).boundingBox();
  expect(firstBox).not.toBeNull();
  expect(secondBox).not.toBeNull();
  expect(Math.abs((firstBox?.y ?? 0) - (secondBox?.y ?? 0))).toBeLessThan(4);
  expect((secondBox?.x ?? 0) - (firstBox?.x ?? 0)).toBeGreaterThan(80);

  // Quick stock adjust and editing/deleting remain reachable from thumbnail tiles.
  await card(page, 'C-0603-100N').getByRole('button', { name: '100nF 贴片电容 库存加 1' }).click();
  await expect(card(page, 'C-0603-100N').locator('.thumb-stock')).toContainText('86');
  await expect(page.locator('.toast')).toContainText('入库 +1');
  await expect(card(page, 'O-TERM-2P-508').getByRole('button', { name: '2P 5.08mm 螺钉接线端子 库存减 1' })).toBeDisabled();

  await tenK.locator('.thumb-main').click();
  const formDialog = page.getByTestId('material-form-dialog');
  await expect(formDialog).toBeVisible();
  await expect(formDialog.locator('.dialog-title')).toHaveText('编辑物料');
  await formDialog.getByRole('button', { name: '取消' }).click();
  await expect(formDialog).not.toBeVisible();

  await card(page, 'R-0603-4K7').getByRole('button', { name: '删除 4.7kΩ 贴片电阻' }).click();
  const deleteDialog = page.getByTestId('delete-dialog');
  await expect(deleteDialog).toBeVisible();
  await deleteDialog.getByRole('button', { name: '取消' }).click();
  await expect(deleteDialog).not.toBeVisible();

  // The view preference is stored locally, not in SQLite, and survives a reload.
  await page.reload();
  await expect(card(page, 'R-0402-10K')).toBeVisible({ timeout: 30_000 });
  await expect(grid).toHaveAttribute('data-view', 'thumbnail');
  await expect(page.getByTestId('view-thumbnail')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.material-thumb')).toHaveCount(9);
  await expect(card(page, 'C-0603-100N').locator('.thumb-stock')).toContainText('86');

  await page.getByTestId('view-detail').click();
  await expect(grid).toHaveAttribute('data-view', 'detail');
  await expect(page.locator('.card-title-button')).toHaveCount(9);
  await expect(page.locator('.material-thumb')).toHaveCount(0);
  await page.reload();
  await expect(card(page, 'R-0402-10K')).toBeVisible({ timeout: 30_000 });
  await expect(grid).toHaveAttribute('data-view', 'detail');
  await expect(page.getByTestId('view-detail')).toHaveAttribute('aria-pressed', 'true');
});
