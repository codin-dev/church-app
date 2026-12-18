import { expect, test } from '@playwright/test';
import { SECRETARY, setupRegistry } from './registryFixtures';

test('report errors offer a retry and mobile actions fit the screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await setupRegistry(page, { ...SECRETARY, permissions: ['view_secretariat_reports'] });
  let unavailable = true;
  await page.route('**/api/v1/secretariat-reports', route => route.fulfill({
    json: unavailable ? { success: false } : {
      success: true,
      data: [{
        id: 1, year: 2025, generated_by_name: 'Ana Popescu',
        generated_at: '2026-01-03T08:00:00Z', pptx_file_path: 'example.pptx',
      }],
    },
  }));
  await page.goto('/dashboard/secretariat-reports');
  const retry = page.getByRole('button', { name: 'Încearcă din nou' });
  await expect(retry).toBeVisible();
  await expect(page.getByText('Niciun raport generat')).toHaveCount(0);
  unavailable = false;
  await retry.click();
  await expect(page.getByRole('button', { name: 'Descarcă PPTX' })).toBeVisible();
  const remove = page.getByRole('button', { name: 'Șterge', exact: true });
  await expect(remove).toBeVisible();
  expect(await remove.evaluate(button => button.getBoundingClientRect().right)).toBeLessThanOrEqual(375);
});
