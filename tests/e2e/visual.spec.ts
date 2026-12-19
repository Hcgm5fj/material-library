import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { buildCsv, navigateViaDrawer, openApp } from './helpers';

/**
 * Captures the screenshots linked from the README. It also acts as a quick visual
 * smoke test: every screen shown here has loaded its real data before capture.
 */
test('capture product screenshots', async ({ page, browser }, testInfo) => {
  const shots = path.resolve('docs/screenshots');
  await fs.mkdir(shots, { recursive: true });

  await openApp(page);
  await page.screenshot({ path: path.join(shots, '01-home-mobile.png') });
  await page.getByTestId('view-thumbnail').click();
  await expect(page.getByTestId('materials-grid')).toHaveAttribute('data-view', 'thumbnail');
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(shots, '01b-home-thumbnails-mobile.png') });
  await page.getByTestId('view-detail').click();
  await expect(page.getByTestId('materials-grid')).toHaveAttribute('data-view', 'detail');

  await page.getByTestId('fab-add').click();
  await page.getByTestId('form-category-capacitor').click();
  await page.locator('#material-field-code').fill('C-0603-1U');
  await page.locator('#material-field-name').fill('1µF 贴片电容');
  await page.locator('#material-field-capacitance').fill('1µF');
  await page.locator('#material-field-voltage').fill('50V');
  await page.locator('#material-field-dielectric').fill('X7R');
  await page.getByRole('button', { name: '0603', exact: true }).click();
  await page.locator('#material-field-location').fill('B柜-1层-4盒');
  await page.locator('#material-field-purchaseSource').fill('立创商城 C15849');
  await page.locator('#material-field-quantity').fill('80');
  await page.locator('#material-field-minStock').fill('100');
  await page.getByTestId('material-form-dialog').locator('.dialog-body').evaluate((node) => {
    node.scrollTop = 0;
  });
  await page.screenshot({ path: path.join(shots, '02-add-form-mobile.png') });
  await page.getByTestId('material-form-dialog').locator('.dialog-body').evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  await page.screenshot({ path: path.join(shots, '02b-add-form-stock-mobile.png') });
  await page.getByTestId('material-form-dialog').getByRole('button', { name: '取消' }).click();

  await page.getByTestId('manage-categories').click();
  await expect(page.getByTestId('category-manager-dialog')).toBeVisible();
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(shots, '10-categories-mobile.png') });
  await page.getByTestId('category-manager-done').click();
  await expect(page.getByTestId('category-manager-dialog')).not.toBeVisible();

  await page.getByTestId('alert-banner').click();
  await expect(page.getByTestId('material-card')).toHaveCount(3);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(shots, '03-alerts-mobile.png') });

  await navigateViaDrawer(page, 'data');
  await expect(page.getByTestId('choose-csv')).toBeVisible();
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(shots, '04-data-mobile.png') });
  await page.evaluate(() => window.scrollTo(0, 560));
  await page.screenshot({ path: path.join(shots, '05-data-storage-mobile.png') });
  await page.evaluate(() => window.scrollTo(0, 0));

  const csvPath = testInfo.outputPath('preview-demo.csv');
  await fs.writeFile(
    csvPath,
    `\uFEFF${buildCsv([
      {
        code: 'R-0402-10K',
        name: '10kΩ 贴片电阻',
        category: '电阻',
        pkg: '0402',
        qty: '20',
        unit: '个',
        loc: 'A柜-3层-2盒',
        min: '100',
        source: '立创商城 C25804',
        remark: '补货',
        resistance: '10kΩ',
        tolerance: '±1%',
        power: '0.0625W',
      },
      {
        code: 'C-NEW-100N',
        name: '100nF 贴片电容（新编码）',
        category: '电容',
        pkg: '0603',
        qty: '20',
        unit: '个',
        loc: 'B柜-1层-5盒',
        min: '80',
        source: '采购',
        capacitance: '100nF',
        voltage: '50V',
        dielectric: 'X7R',
      },
      {
        code: 'C-NEW-10U',
        name: '10µF 贴片电容（补货）',
        category: '电容',
        pkg: '0805',
        qty: '2',
        unit: '盘',
        loc: 'B柜-1层-2盒',
        min: '2',
        source: '采购',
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
        source: '淘宝',
        remark: '新增',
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
        source: '淘宝',
      },
    ])}`,
    'utf8',
  );
  await page.getByTestId('csv-file-input').setInputFiles(csvPath);
  await expect(page.getByTestId('import-preview')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('import-dialog').locator('.dialog-body').evaluate((node) => {
    node.scrollTop = 0;
  });
  await page.screenshot({ path: path.join(shots, '06-import-preview-mobile.png') });
  await page.getByTestId('import-dialog').getByRole('button', { name: '关闭弹窗' }).click();
  await expect(page.getByTestId('import-dialog')).not.toBeVisible();

  const desktopContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
    locale: 'zh-CN',
  });
  const desktopPage = await desktopContext.newPage();
  await openApp(desktopPage);
  await desktopPage.screenshot({ path: path.join(shots, '07-desktop-home.png') });
  await desktopPage.getByTestId('view-thumbnail').click();
  await expect(desktopPage.getByTestId('materials-grid')).toHaveAttribute('data-view', 'thumbnail');
  await desktopPage.waitForTimeout(250);
  await desktopPage.screenshot({ path: path.join(shots, '07b-desktop-thumbnails.png') });
  await desktopPage.getByTestId('view-detail').click();
  await expect(desktopPage.getByTestId('materials-grid')).toHaveAttribute('data-view', 'detail');
  await desktopPage.locator('.desktop-sidebar').getByTestId('nav-data').click();
  await expect(desktopPage.getByTestId('choose-csv')).toBeVisible();
  await desktopPage.waitForTimeout(300);
  await desktopPage.screenshot({ path: path.join(shots, '08-desktop-data.png') });
  await desktopPage.locator('.desktop-sidebar').getByTestId('nav-alerts').click();
  await expect(desktopPage.getByTestId('material-card')).toHaveCount(3);
  await desktopPage.waitForTimeout(300);
  await desktopPage.screenshot({ path: path.join(shots, '09-desktop-alerts.png') });
  await desktopContext.close();
});
