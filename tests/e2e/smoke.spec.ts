import { expect, test } from '@playwright/test';

test('smoke: first launch renders the seeded SQLite inventory', async ({ page }) => {
  const logs: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') logs.push(`${message.type()}: ${message.text()}`);
  });
  page.on('pageerror', (error) => logs.push(`pageerror: ${error.message}`));

  await page.goto('/');
  await expect(page.getByTestId('material-card').first()).toBeVisible({ timeout: 30_000 });
  console.log('VISIBLE CARDS', await page.getByTestId('material-card').count());
  console.log('BROWSER LOGS', JSON.stringify(logs, null, 2));
  await page.screenshot({ path: 'test-results/home.png', fullPage: true });
});
