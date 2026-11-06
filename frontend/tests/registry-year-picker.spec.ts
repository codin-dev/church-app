import { expect, test } from '@playwright/test';
import { SECRETARY, setupRegistry } from './registryFixtures';

test('clicking the year already shown keeps its list instead of loading forever', async ({ page }) => {
  await setupRegistry(page, SECRETARY);
  await page.goto('/dashboard/registry');

  const rows = page.getByTestId('registry-row');
  await expect(rows.first()).toBeVisible();
  const count = await rows.count();

  await page.getByRole('button', { name: /2026 · curent/ }).click();

  await expect(page.getByText('Se încarcă…')).toHaveCount(0);
  await expect(rows).toHaveCount(count);
});
