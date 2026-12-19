import { expect, test, type Page } from '@playwright/test';
import { CSV_HEADERS, navigateViaDrawer, openApp } from './helpers';

interface SavedFile {
  base64: string;
  fileName: string;
  mimeType: string;
}

async function getSavedFiles(page: Page): Promise<SavedFile[]> {
  return (await page.evaluate(() => (window as unknown as { __savedFiles: SavedFile[] }).__savedFiles)) as SavedFile[];
}

test('Android app mode: skips the web service worker and exports files through the native bridge', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 412, height: 900 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'zh-CN',
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36 MaterialLibraryAndroid/1.0',
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const harness = window as unknown as {
      __savedFiles: SavedFile[];
      AndroidApp: { saveBase64File: (base64: string, fileName: string, mimeType: string) => boolean };
    };
    harness.__savedFiles = [];
    harness.AndroidApp = {
      saveBase64File(base64, fileName, mimeType) {
        harness.__savedFiles.push({ base64, fileName, mimeType });
        return true;
      },
    };
  });

  await openApp(page);
  await expect(page.getByTestId('material-card')).toHaveCount(9);

  // In the APK, assets come from the package and no service worker should be registered.
  await page.waitForTimeout(400);
  const registrationCount = await page.evaluate(async () =>
    'serviceWorker' in navigator ? (await navigator.serviceWorker.getRegistrations()).length : 0,
  );
  expect(registrationCount).toBe(0);

  await navigateViaDrawer(page, 'data');
  await expect(page.getByTestId('installed-status')).toContainText('已作为独立应用运行');
  await expect(page.getByTestId('install-app')).toHaveCount(0);

  await page.getByTestId('download-template').click();
  await expect(page.locator('.toast')).toContainText('CSV 模板已保存到手机“下载”目录');
  let files = await getSavedFiles(page);
  expect(files).toHaveLength(1);
  expect(files[0]).toMatchObject({ fileName: '物料库-CSV模板.csv' });
  expect(files[0].mimeType).toContain('text/csv');
  const template = Buffer.from(files[0].base64, 'base64').toString('utf8').replace(/^\uFEFF/, '');
  expect(template.trim().split(/\r?\n/)).toEqual([CSV_HEADERS.join(',')]);

  await page.getByTestId('export-backup').click();
  await expect(page.locator('.toast')).toContainText('备份已保存到手机“下载”目录');
  files = await getSavedFiles(page);
  expect(files).toHaveLength(2);
  expect(files[1].fileName).toMatch(/^物料库备份-\d{4}-\d{2}-\d{2}-\d{4}\.json$/);
  expect(files[1].mimeType).toContain('application/json');
  const backup = JSON.parse(Buffer.from(files[1].base64, 'base64').toString('utf8')) as {
    app: string;
    materials: unknown[];
  };
  expect(backup.app).toBe('material-library');
  expect(backup.materials).toHaveLength(9);

  // If Android cannot write the file, the UI must say so instead of pretending it worked.
  await page.evaluate(() => {
    (
      window as unknown as {
        AndroidApp: { saveBase64File: (base64: string, fileName: string, mimeType: string) => boolean };
      }
    ).AndroidApp.saveBase64File = () => false;
  });
  await page.getByTestId('export-csv').click();
  await expect(page.locator('.toast.toast-error')).toContainText('无法写入手机存储');
  expect(await getSavedFiles(page)).toHaveLength(2);

  await context.close();
});
