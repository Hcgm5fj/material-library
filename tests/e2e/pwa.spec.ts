import { expect, test } from '@playwright/test';
import { card, openApp } from './helpers';

test('manifest, service worker precache and offline inventory operation', async ({ page, context }) => {
  await openApp(page);

  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
  const manifest = (await (await page.request.get('/manifest.webmanifest')).json()) as {
    name: string;
    short_name: string;
    start_url: string;
    display: string;
    theme_color: string;
    icons: Array<{ src: string; sizes: string; purpose?: string }>;
  };
  expect(manifest).toMatchObject({
    name: '物料库 · 电子元器件库存',
    short_name: '物料库',
    start_url: '/',
    display: 'standalone',
    theme_color: '#173f38',
  });
  expect(manifest.icons).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ src: '/icons/icon-192.png', sizes: '192x192', purpose: 'any' }),
      expect.objectContaining({ src: '/icons/icon-512.png', sizes: '512x512', purpose: 'any' }),
      expect.objectContaining({ src: '/icons/icon-maskable-512.png', sizes: '512x512', purpose: 'maskable' }),
    ]),
  );
  for (const icon of manifest.icons) {
    const response = await page.request.get(icon.src);
    expect(response.ok(), `${icon.src} should be reachable`).toBe(true);
    expect(response.headers()['content-type']).toContain('image/png');
  }

  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, { timeout: 20_000 });
  const serviceWorker = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return {
      activeState: registration.active?.state,
      scope: registration.scope,
      controller: Boolean(navigator.serviceWorker.controller),
    };
  });
  expect(serviceWorker).toMatchObject({ activeState: 'activated', scope: 'http://127.0.0.1:4173/', controller: true });

  // Reload once online so the installability check runs with a controlled page and completed precache.
  await page.reload();
  await expect(card(page, 'R-0402-10K')).toBeVisible({ timeout: 30_000 });
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), undefined, { timeout: 20_000 });

  const cachedPaths = await page.evaluate(async () => {
    const keys = await caches.keys();
    const shellKey = keys.find((key) => key.startsWith('material-library-shell-'));
    if (!shellKey) return [];
    const cache = await caches.open(shellKey);
    return (await cache.keys()).map((request) => new URL(request.url).pathname);
  });
  expect(cachedPaths).toEqual(
    expect.arrayContaining([
      '/index.html',
      '/manifest.webmanifest',
      '/favicon.svg',
      '/icons/icon-192.png',
      '/icons/icon-512.png',
      '/icons/icon-maskable-512.png',
    ]),
  );
  expect(cachedPaths.some((item) => item.endsWith('.wasm'))).toBe(true);
  expect(cachedPaths.some((item) => /\/assets\/dbWorker-.*\.js$/.test(item))).toBe(true);
  expect(cachedPaths.some((item) => /\/assets\/index-.*\.js$/.test(item))).toBe(true);

  const cdp = await context.newCDPSession(page);
  const manifestDebug = (await cdp.send('Page.getAppManifest')) as {
    url?: string;
    errors?: Array<{ message: string }>;
  };
  const installability = (await cdp.send('Page.getInstallabilityErrors')) as {
    installabilityErrors?: Array<{ errorId: string; errorArguments?: unknown[] }>;
  };
  console.log('MANIFEST ERRORS', JSON.stringify(manifestDebug.errors ?? []));
  console.log('INSTALLABILITY ERRORS', JSON.stringify(installability.installabilityErrors ?? []));
  expect(manifestDebug.errors ?? []).toEqual([]);
  // Playwright test contexts are incognito, so Chromium reports in-incognito for every PWA.
  // Everything else (manifest, icons, service worker, start URL) must pass.
  const realInstallabilityErrors = (installability.installabilityErrors ?? []).filter(
    (error) => error.errorId !== 'in-incognito',
  );
  expect(realInstallabilityErrors).toEqual([]);

  // Everything needed to boot and run the database must now work without the network.
  await context.setOffline(true);
  await page.reload();
  await expect(card(page, 'R-0402-10K')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('material-card')).toHaveCount(9);
  await expect(page.getByTestId('alert-banner')).toContainText('3 种物料需要补货');
  await page.getByRole('button', { name: '100nF 贴片电容 库存加 1' }).click();
  await expect(card(page, 'C-0603-100N').getByTestId('stock-value')).toContainText('86');
  await expect(page.locator('.toast')).toContainText('入库 +1');

  // A second offline reload proves the SQLite image was written to IndexedDB, not just held in memory.
  await page.reload();
  await expect(card(page, 'C-0603-100N')).toBeVisible({ timeout: 30_000 });
  await expect(card(page, 'C-0603-100N').getByTestId('stock-value')).toContainText('86');
  await context.setOffline(false);
});
