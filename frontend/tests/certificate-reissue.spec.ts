import { expect, test, type Page } from '@playwright/test';
import { tokenFor } from './registryFixtures';

// A certificate whose registry number was cancelled is re-issued with a new number; the old one stays cancelled.
// Desktop width: the table is shown, the phone list (which repeats the badges) is hidden.

const request = (reissued: boolean) => ({
  id: 1, member_id: 1, member_full_name: 'Ana Popescu', certificate_type: 'membership', status: 'issued', request_source: 'member',
  requested_at: '2026-10-20T10:00:00Z', approved_at: '2026-10-21T10:00:00Z', notes: null,
  certificate: {
    id: 101, request_id: 1, certificate_number: reissued ? '163' : '141', file_path: '/x.pdf', issued_at: '2026-10-21T10:00:00Z',
  },
  certificate_registry_cancelled: !reissued,
});

async function mockApi(page: Page, reissue: { status: number; message?: string }) {
  const state = { reissued: false, reissueCalls: [] as string[] };
  await page.route(url => url.pathname.includes('/api/v1/'), route => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() === 'POST' && path.endsWith('/certificates/101/reissue')) {
      state.reissueCalls.push(path);
      if (reissue.status !== 200) {
        return route.fulfill({ status: reissue.status, json: { success: false, message: reissue.message } });
      }
      state.reissued = true;
      return route.fulfill({ status: 200, json: { success: true, data: request(true) } });
    }
    const data = path.endsWith('/certificates/requests/with-certificates') ? [request(state.reissued)] : [];
    return route.fulfill({ status: 200, json: { success: true, data } });
  });
  return state;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(t => localStorage.setItem('accessToken', t), tokenFor(3, ['secretary'], ['issue_certificates', 'approve_certificates']));
  await page.setViewportSize({ width: 1280, height: 900 });
});

test('re-issues a certificate with a cancelled number from the actions menu', async ({ page }) => {
  const state = await mockApi(page, { status: 200 });
  await page.goto('/dashboard/requests');
  await expect(page.getByRole('table').getByText('Nr. anulat')).toBeVisible();

  await page.getByRole('button', { name: 'Acțiuni pentru cererea lui Ana Popescu' }).click();
  await page.getByRole('menuitem', { name: 'Emite din nou cu număr nou' }).click();

  const dialog = page.getByRole('dialog', { name: 'Emite din nou cu număr nou' });
  await expect(dialog.getByText('Adeverința va primi un număr nou. Numărul vechi rămâne anulat în registru.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Emite din nou' }).click();

  await expect(dialog).toHaveCount(0);
  expect(state.reissueCalls).toEqual(['/api/v1/certificates/101/reissue']);
  await expect(page.getByText('Nr. anulat')).toHaveCount(0);
  await expect(page.getByRole('table').getByText('Nr. 163')).toBeVisible();

  await page.getByRole('button', { name: 'Acțiuni pentru cererea lui Ana Popescu' }).click();
  await expect(page.getByRole('menuitem', { name: 'Regenerează adeverința' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Emite din nou cu număr nou' })).toHaveCount(0);
});

test('Renunță closes the dialog without re-issuing', async ({ page }) => {
  const state = await mockApi(page, { status: 200 });
  await page.goto('/dashboard/requests');

  await page.getByRole('button', { name: 'Acțiuni pentru cererea lui Ana Popescu' }).click();
  await page.getByRole('menuitem', { name: 'Vezi detalii' }).click();
  await page.getByRole('button', { name: 'Emite din nou cu număr nou' }).click();
  await page.getByRole('button', { name: 'Renunță' }).click();

  await expect(page.getByRole('dialog', { name: 'Emite din nou cu număr nou' })).toHaveCount(0);
  expect(state.reissueCalls).toEqual([]);
  await expect(page.getByRole('table').getByText('Nr. anulat')).toBeVisible();
});

test('shows the server error inside the dialog', async ({ page }) => {
  await mockApi(page, { status: 409, message: 'Anul 2026 este închis.' });
  await page.goto('/dashboard/requests');

  await page.getByRole('button', { name: 'Acțiuni pentru cererea lui Ana Popescu' }).click();
  await page.getByRole('menuitem', { name: 'Emite din nou cu număr nou' }).click();
  const dialog = page.getByRole('dialog', { name: 'Emite din nou cu număr nou' });
  await dialog.getByRole('button', { name: 'Emite din nou' }).click();

  await expect(dialog.getByRole('alert')).toHaveText('Anul 2026 este închis.');
  await expect(dialog.getByRole('button', { name: 'Emite din nou' })).toBeEnabled();
  await expect(page.getByRole('table').getByText('Nr. anulat')).toBeVisible();
});
