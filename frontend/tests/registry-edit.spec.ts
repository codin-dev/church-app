import { expect, test } from '@playwright/test';
import { PASTOR, realisticRegistry, SECRETARY, setupRegistry, year } from './registryFixtures';

test('"Corectează" fixes the text of a manual number', async ({ page }) => {
  const calls = await setupRegistry(page, SECRETARY);
  await page.goto('/dashboard/registry');

  const row = page.getByTestId('registry-row').filter({ hasText: 'Convocare adunare generală' });
  await row.getByRole('button', { name: 'Corectează' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading')).toHaveText('Corectezi Nr. 140 / 02.10.2026');
  await expect(dialog.getByLabel('Pentru ce')).toHaveValue('Convocare adunare generală');
  await expect(dialog.getByLabel('Pentru ce')).toHaveAttribute('maxlength', '500');
  await expect(dialog.getByLabel('Către / de la cine')).toHaveAttribute('maxlength', '255');

  await dialog.getByLabel('Pentru ce').fill('   ');
  await dialog.getByRole('button', { name: 'Salvează' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Scrie pentru ce e numărul.');
  expect(calls.filter(c => c.method === 'PATCH')).toHaveLength(0);

  await dialog.getByLabel('Pentru ce').fill('Convocare adunare generală extraordinară');
  await dialog.getByLabel('Către / de la cine').fill('');
  await dialog.getByRole('button', { name: 'Salvează' }).click();
  await expect(dialog).toBeHidden();
  expect(calls.find(c => c.method === 'PATCH')).toMatchObject({
    path: '/registry/41', body: { subject: 'Convocare adunare generală extraordinară', counterparty: null },
  });
  await expect(page.getByTestId('registry-row').filter({ hasText: 'adunare generală extraordinară' })).toBeVisible();
});

test('"Corectează" shows the server error in the dialog and Escape closes it', async ({ page }) => {
  await setupRegistry(page, SECRETARY);
  await page.route(url => /\/api\/v1\/registry\/41$/.test(url.pathname), route =>
    route.request().method() === 'PATCH'
      ? route.fulfill({ status: 409, json: { success: false, message: 'Anul 2026 este închis.' } })
      : route.fallback());
  await page.goto('/dashboard/registry');

  await page.getByTestId('registry-row').filter({ hasText: 'Convocare' }).getByRole('button', { name: 'Corectează' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Salvează' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Anul 2026 este închis.');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('"Corectează" appears only where the backend allows the edit', async ({ page }) => {
  await setupRegistry(page, PASTOR);
  await page.goto('/dashboard/registry');

  const rows = page.getByTestId('registry-row');
  // Own manual number
  await expect(rows.filter({ hasText: 'autorizația pentru tabără' }).getByRole('button', { name: 'Corectează' })).toBeVisible();
  // Someone else's manual number, an automatic one, a cancelled one, an imported one
  for (const text of ['Convocare adunare generală', 'pentru școală', 'număr dat greșit', 'Comunitatea Muntenia']) {
    await expect(rows.filter({ hasText: text }).getByRole('button', { name: 'Corectează' })).toHaveCount(0);
  }
  // Closed year: nothing to correct
  await page.getByRole('button', { name: '2025' }).click();
  await expect(rows.first()).toContainText('Dan Vasile');
  await expect(page.getByRole('button', { name: 'Corectează' })).toHaveCount(0);
});

test('the secretary may correct any manual number', async ({ page }) => {
  await setupRegistry(page, SECRETARY);
  await page.goto('/dashboard/registry');
  await expect(page.getByTestId('registry-row').filter({ hasText: 'autorizația pentru tabără' })
    .getByRole('button', { name: 'Corectează' })).toBeVisible();
});

test('before the start is confirmed, others see a short line and no "Cere un număr"', async ({ page }) => {
  const data = { years: [year(2026, { nextNumber: 120, startNumber: 120, startConfirmed: false, isCurrent: true })], entries: [] };
  await setupRegistry(page, PASTOR, data);
  await page.goto('/dashboard/registry');

  await expect(page.getByText('Registrul încă nu a fost pornit. Secretarul trebuie să confirme numărul de pornire.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cere un număr' })).toHaveCount(0);
  await expect(page.getByLabel('Numărul de pornire')).toHaveCount(0);
});

test('the manager confirms the start before "Cere un număr" appears', async ({ page }) => {
  const data = { years: [year(2026, { nextNumber: 120, startNumber: 120, startConfirmed: false, isCurrent: true })], entries: [] };
  await setupRegistry(page, SECRETARY, data);
  await page.goto('/dashboard/registry');

  await expect(page.getByLabel('Numărul de pornire')).toBeVisible();
  await expect(page.getByText('Registrul încă nu a fost pornit.', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cere un număr' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirmă' }).click();
  await expect(page.getByRole('button', { name: 'Cere un număr' })).toBeVisible();
});

test('source links show only for pages the viewer may open', async ({ page }) => {
  await setupRegistry(page, PASTOR);
  await page.goto('/dashboard/registry');

  const automatic = page.getByTestId('registry-row').filter({ hasText: 'pentru școală' });
  await expect(automatic).toContainText('Adeverință de membru · Ion Marin');
  await expect(automatic.getByRole('link')).toHaveCount(0);
  await expect(page.getByTestId('registry-row').getByRole('link')).toHaveCount(0);
});

test('a viewer with only the registration page gets only that link', async ({ page }) => {
  const data = realisticRegistry();
  data.entries.find(e => e.id === 42)!.sourceExists = true;
  await setupRegistry(page, { ...PASTOR, permissions: [...PASTOR.permissions, 'view_registrations'] }, data);
  await page.goto('/dashboard/registry');

  const links = page.getByTestId('registry-row').getByRole('link');
  await expect(links).toHaveCount(1);
  await expect(links).toHaveAttribute('href', '/dashboard/registrations');
});

test('Escape closes the take-number sheet on a phone and the cancel dialog', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await setupRegistry(page, SECRETARY);
  await page.goto('/dashboard/registry');

  await page.getByRole('button', { name: 'Cere un număr' }).click();
  await expect(page.getByLabel('Pentru ce')).toHaveAttribute('maxlength', '500');
  await expect(page.getByLabel('Către / de la cine')).toHaveAttribute('maxlength', '255');
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Pentru ce')).toHaveCount(0);

  await page.getByTestId('registry-row').filter({ hasText: 'Convocare' }).getByRole('button', { name: 'Anulează' }).click();
  await expect(page.getByLabel('Motivul anulării')).toHaveAttribute('maxlength', '500');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
