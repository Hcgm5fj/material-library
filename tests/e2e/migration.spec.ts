import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { card, lowCards, searchFor } from './helpers';

test('a schema-v1 database is migrated in place: legacy rows survive and custom categories become usable', async ({
  page,
}) => {
  const fixture = await fs.readFile(path.resolve('tests/fixtures/legacy-v1.sqlite'));
  await page.goto('/manifest.webmanifest');
  await page.evaluate(async (base64) => {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('material-library-local', 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains('kv')) database.createObjectStore('kv');
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const database = request.result;
        const tx = database.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(bytes, 'sqlite-database');
        tx.oncomplete = () => {
          database.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      };
    });
  }, fixture.toString('base64'));

  await page.goto('/');
  await expect(page.getByTestId('material-card').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('material-card')).toHaveCount(4);
  await expect(lowCards(page)).toHaveCount(2);
  await expect(page.getByTestId('alert-banner')).toContainText('2 种物料需要补货');
  await expect(card(page, 'LEGACY-R1')).toContainText('旧库 10kΩ 电阻');
  await expect(card(page, 'LEGACY-R1')).toContainText('10kΩ · ±1% · 0.0625W');
  await expect(card(page, 'LEGACY-R1')).toContainText('购买来源：旧来源');
  await expect(card(page, 'LEGACY-R1').locator('.meta-chip', { hasText: '旧库A柜' })).toBeVisible();
  await expect(card(page, 'LEGACY-C1').getByTestId('stock-value')).toContainText('30');
  await expect(card(page, 'LEGACY-M1')).toContainText('ESP32-WROOM-32E · 3.3V · Wi-Fi + BLE');
  await expect(card(page, 'LEGACY-O1')).toHaveAttribute('data-low', 'true');
  await expect(card(page, 'R-0402-10K')).toHaveCount(0);

  // Built-in categories are created by the migration.
  await page.getByTestId('manage-categories').click();
  const manager = page.getByTestId('category-manager-dialog');
  await expect(manager).toBeVisible();
  await expect(manager.locator('.category-item')).toHaveCount(4);
  await page.locator('#category-new-label').fill('升级后新增');
  await page.getByTestId('add-category').click();
  const item = manager.locator('.category-item', { hasText: '升级后新增' });
  await expect(item).toHaveCount(1);
  await manager.getByTestId('category-manager-done').click();
  await expect(manager).not.toBeVisible();

  // Saving a material with the new category proves the old four-value CHECK was replaced.
  await page.getByTestId('fab-add').click();
  const form = page.getByTestId('material-form-dialog');
  await expect(form).toBeVisible();
  await page.locator('#material-field-code').fill('AFTER-MIGRATE');
  await page.locator('#material-field-name').fill('升级后新增物料');
  await form.getByRole('button', { name: '升级后新增', exact: true }).click();
  await expect(form.locator('#material-field-resistance')).toHaveCount(0);
  await page.locator('#material-field-quantity').fill('2');
  await page.locator('#material-field-location').fill('升级测试柜');
  await page.getByTestId('save-material').click();
  await expect(form).not.toBeVisible();
  await searchFor(page, 'AFTER-MIGRATE');
  await expect(card(page, 'AFTER-MIGRATE')).toBeVisible();
  await expect(card(page, 'AFTER-MIGRATE').locator('.category-badge')).toHaveText('升级后新增');
  await page.getByTestId('reset-all-filters').click();
  await expect(page.getByTestId('material-card')).toHaveCount(5);

  await page.reload();
  await expect(page.getByTestId('material-card').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('material-card')).toHaveCount(5);
  await expect(card(page, 'LEGACY-R1')).toContainText('旧库 10kΩ 电阻');
  await expect(card(page, 'AFTER-MIGRATE').locator('.category-badge')).toHaveText('升级后新增');
});
