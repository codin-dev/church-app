import path from 'node:path';
import { expect, test } from '@playwright/test';
import { SECRETARY, setupRegistry } from './registryFixtures';

// Evidence screenshots of the registry page; runs only when REGISTRY_SCREENS_DIR says where to save them.
const dir = process.env.REGISTRY_SCREENS_DIR;
test.skip(!dir, 'set REGISTRY_SCREENS_DIR to take the screenshots');

for (const { name, width, height } of [
  { name: 'registry-desktop.png', width: 1280, height: 900 },
  { name: 'registry-mobile.png', width: 375, height: 812 },
]) {
  test(`registry page screenshot ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await setupRegistry(page, SECRETARY);
    await page.goto('/dashboard/registry');
    await expect(page.getByText('Numerele mai mici de 140 au fost date înainte de registru.')).toBeVisible();
    await page.screenshot({ path: path.join(dir!, name), fullPage: true });
  });
}
