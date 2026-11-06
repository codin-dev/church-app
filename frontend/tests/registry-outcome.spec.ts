import { expect, test } from '@playwright/test';
import { SECRETARY, entry, setupRegistry, year } from './registryFixtures';

test('a rejected request row says so, an approved one too, a manual row says nothing', async ({ page }) => {
  const request = { direction: 'in', category: 'baptism_request', sourceType: 'baptism_request', sourceExists: true };
  await setupRegistry(page, SECRETARY, {
    years: [year(2026, { nextNumber: 13, usedCount: 3, isCurrent: true })],
    entries: [
      entry(3, 12, '2026-10-24', { ...request, sourceId: 2, sourceRejected: true, subject: 'Cerere de botez · Test Respins' }),
      entry(2, 11, '2026-10-23', { ...request, sourceId: 1, subject: 'Cerere de botez · Ana Pop' }),
      entry(1, 10, '2026-10-22', { subject: 'Adresă către primărie' }),
    ],
  });
  await page.goto('/dashboard/registry');

  const rows = page.getByTestId('registry-row');
  await expect(rows.filter({ hasText: 'Test Respins' }).getByTestId('registry-outcome')).toHaveText('Respinsă');
  await expect(rows.filter({ hasText: 'Ana Pop' }).getByTestId('registry-outcome')).toHaveText('Aprobată');
  await expect(rows.filter({ hasText: 'Adresă către primărie' }).getByTestId('registry-outcome')).toHaveCount(0);
});
