import { expect, test } from '@playwright/test';
import { tokenFor } from './registryFixtures';

// A certificate whose registry number was cancelled is never regenerated (it would print the cancelled number).

const request = (id: number, name: string, cancelled: boolean) => ({
  id, member_id: id, member_full_name: name, certificate_type: 'membership', status: 'issued', request_source: 'member',
  requested_at: '2026-10-20T10:00:00Z', approved_at: '2026-10-21T10:00:00Z', notes: null,
  certificate: { id: 100 + id, request_id: id, certificate_number: String(140 + id), file_path: '/x.pdf', issued_at: '2026-10-21T10:00:00Z' },
  certificate_registry_cancelled: cancelled,
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(t => localStorage.setItem('accessToken', t), tokenFor(3, ['secretary'], ['issue_certificates', 'approve_certificates']));
  await page.route(url => url.pathname.includes('/api/v1/'), route => {
    const path = new URL(route.request().url()).pathname;
    const data = path.endsWith('/certificates/requests/with-certificates')
      ? [request(1, 'Ana Popescu', true), request(2, 'Ion Marin', false)]
      : [];
    return route.fulfill({ status: 200, json: { success: true, data } });
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/dashboard/requests');
});

test('the actions menu offers no regenerate for a cancelled number', async ({ page }) => {
  await page.getByRole('button', { name: 'Acțiuni pentru cererea lui Ana Popescu' }).click();
  await expect(page.getByRole('menuitem', { name: 'Descarcă adeverința' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Regenerează adeverința' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Acțiuni pentru cererea lui Ion Marin' }).click();
  await expect(page.getByRole('menuitem', { name: 'Regenerează adeverința' })).toBeVisible();
});

test('the details offer to re-issue with a new number instead', async ({ page }) => {
  await page.getByRole('button', { name: 'Acțiuni pentru cererea lui Ana Popescu' }).click();
  await page.getByRole('menuitem', { name: 'Vezi detalii' }).click();
  await expect(page.getByText('Numărul acestei adeverințe a fost anulat.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Emite din nou cu număr nou' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Regenerează adeverința' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Șterge cererea și adeverința' })).toBeVisible();
});
