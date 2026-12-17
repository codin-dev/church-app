import { expect, test } from '@playwright/test';
import { entry, PASTOR, realisticRegistry, SECRETARY, SENIOR_PASTOR, setupRegistry, year } from './registryFixtures';

test('secretary takes a manual number and sees it large with copy', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const calls = await setupRegistry(page, SECRETARY);
  await page.goto('/dashboard/registry');

  await expect(page.getByText('Următorul număr')).toBeVisible();
  await page.getByRole('button', { name: 'Cere un număr' }).click();
  await expect(page.getByRole('button', { name: 'Ieșire (document trimis)' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Intrare (document primit)' }).click();
  await page.getByLabel('Către / de la cine').fill('Primăria Sibiu');
  await page.getByLabel('Pentru ce').fill('Adresă privind autorizația pentru tabără');
  await page.getByRole('button', { name: 'Cere numărul' }).click();

  await expect(page.getByText('Nr. 148 / 23.10.2026')).toBeVisible();
  const post = calls.find(c => c.method === 'POST' && c.path === '/registry');
  expect(post?.body).toEqual({ direction: 'in', subject: 'Adresă privind autorizația pentru tabără', counterparty: 'Primăria Sibiu' });

  await page.getByRole('button', { name: 'Copiază' }).click();
  await expect(page.getByRole('button', { name: 'Copiat' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Nr. 148 / 23.10.2026');
  // The list reloads with the new row on top.
  await expect(page.getByTestId('registry-row').first()).toContainText('148');
});

test('empty "Pentru ce" shows "Scrie pentru ce e numărul."', async ({ page }) => {
  const calls = await setupRegistry(page, SECRETARY);
  await page.goto('/dashboard/registry');
  await page.getByRole('button', { name: 'Cere un număr' }).click();
  await page.getByRole('button', { name: 'Cere numărul' }).click();

  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveText('Scrie pentru ce e numărul.');
  await expect(page.getByLabel('Pentru ce')).toHaveAttribute('aria-invalid', 'true');
  expect(calls.filter(c => c.method === 'POST' && c.path === '/registry')).toHaveLength(1);
});

test('cancelling requires a reason and strikes the row', async ({ page }) => {
  const calls = await setupRegistry(page, SECRETARY);
  await page.goto('/dashboard/registry');

  const row = page.getByTestId('registry-row').filter({ hasText: 'Convocare adunare generală' });
  await row.getByRole('button', { name: 'Anulează' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Anulează numărul' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Scrie motivul anulării.');
  expect(calls.filter(c => c.path.endsWith('/cancel'))).toHaveLength(0);

  await dialog.getByLabel('Motivul anulării').fill('Ședința s-a amânat');
  await dialog.getByRole('button', { name: 'Anulează numărul' }).click();
  await expect(dialog).toBeHidden();
  expect(calls.find(c => c.path === '/registry/41/cancel')?.body).toEqual({ reason: 'Ședința s-a amânat' });
  await expect(row.getByText('Anulat', { exact: true })).toBeVisible();
  await expect(row.getByText('Anulat: Ședința s-a amânat')).toBeVisible();
  await expect(row.getByTestId('registry-number')).toHaveCSS('text-decoration-line', 'line-through');
  await expect(row.getByRole('button', { name: 'Anulează' })).toHaveCount(0);
});

test('closed year shows the closing note and no "Cere un număr"', async ({ page }) => {
  await setupRegistry(page, SECRETARY);
  await page.goto('/dashboard/registry');
  await expect(page.getByRole('button', { name: 'Cere un număr' })).toBeVisible();

  await page.getByRole('button', { name: '2025' }).click();
  await expect(page.getByText(/Registrul conține 312 numere.*Doar vizualizare\./)).toBeVisible();
  await expect(page.getByTestId('registry-row').first()).toContainText('Adeverință de transfer · Dan Vasile');
  await expect(page.getByRole('button', { name: 'Cere un număr' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Anulează' })).toHaveCount(0);
});

test('a pastor sees no "Anulează", not even on a number they asked for', async ({ page }) => {
  await setupRegistry(page, PASTOR);
  await page.goto('/dashboard/registry');

  const own = page.getByTestId('registry-row').filter({ hasText: 'autorizația pentru tabără' });
  await expect(own).toBeVisible();
  await expect(own.getByRole('button', { name: 'Corectează' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Anulează' })).toHaveCount(0);
  await expect(page.getByText('Registrul pornește de la nr.')).toHaveCount(0);
});

test('the senior pastor sees "Anulează" on every open number', async ({ page }) => {
  await setupRegistry(page, SENIOR_PASTOR);
  await page.goto('/dashboard/registry');

  const someoneElses = page.getByTestId('registry-row').filter({ hasText: 'Convocare adunare generală' });
  const automatic = page.getByTestId('registry-row').filter({ hasText: 'pentru școală' });
  await expect(someoneElses.getByRole('button', { name: 'Anulează' })).toBeVisible();
  await expect(automatic.getByRole('button', { name: 'Anulează' })).toBeVisible();
});

test('rows show their source, links and the start-number row', async ({ page }) => {
  const calls = await setupRegistry(page, SECRETARY);
  await page.goto('/dashboard/registry');

  const automatic = page.getByTestId('registry-row').filter({ hasText: 'pentru școală' });
  await expect(automatic).toContainText('Generată automat');
  await expect(automatic.getByRole('link')).toHaveAttribute('href', '/dashboard/requests');
  await expect(page.getByTestId('registry-row').filter({ hasText: 'Cerere adeverință' })).toContainText('rezolvată prin nr. 147');
  await expect(page.getByTestId('registry-row').filter({ hasText: 'Maria Stan' })).toContainText('Documentul a fost șters din aplicație');
  await expect(page.getByTestId('registry-row').filter({ hasText: 'Comunitatea Muntenia' })).toContainText('Importat');
  await expect(page.getByTestId('registry-row').filter({ hasText: 'autorizația pentru tabără' })).toContainText('cerut de Pastor Ionescu');
  await expect(page.getByText(/luat de/)).toHaveCount(0);
  await expect(page.getByText('Numerele mai mici de 140 au fost date înainte de registru.')).toBeVisible();

  await page.getByLabel('Arată').selectOption('Anulate');
  await expect.poll(() => calls.filter(c => c.method === 'GET' && c.path === '/registry').at(-1)?.search).toContain('cancelled=true');
  await expect(page.getByTestId('registry-row')).toHaveCount(1);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descarcă PDF' }).click();
  expect((await download).suggestedFilename()).toBe('registru_2026.pdf');
});

test('the registry manager confirms the start number', async ({ page }) => {
  const data = { years: [year(2026, { nextNumber: 120, startNumber: 120, startConfirmed: false, isCurrent: true })], entries: [] };
  const calls = await setupRegistry(page, SECRETARY, data);
  await page.goto('/dashboard/registry');

  await expect(page.getByText('Registrul pornește de la nr. 120. Alege un număr mai mare decât orice număr dat anul acesta, inclusiv cele date pe WhatsApp sau pe hârtie.')).toBeVisible();
  await page.getByLabel('Numărul de pornire').fill('135');
  await page.getByRole('button', { name: 'Confirmă' }).click();
  expect.soft(calls.find(c => c.method === 'PUT')?.path).toBe('/registry/years/2026/start');
  await expect(page.getByText('Registrul pornește de la nr.')).toHaveCount(0);
  expect(calls.find(c => c.method === 'PUT')?.body).toEqual({ startNumber: 135 });
});

test('a past unclosed year can be closed after confirming', async ({ page }) => {
  const calls = await setupRegistry(page, SECRETARY);
  await page.goto('/dashboard/registry');

  await page.getByRole('button', { name: /2024.*De închis/ }).click();
  await page.getByRole('button', { name: 'Închide anul 2024' }).click();
  await expect(page.getByRole('dialog', { name: 'Închizi anul 2024?' }).getByText('După închidere nu se mai poate modifica nimic în el.')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Închide anul' }).click();
  await expect(page.getByText(/Anul 2024 a fost închis\..*Doar vizualizare\./)).toBeVisible();
  expect(calls.find(c => c.method === 'POST' && c.path === '/registry/years/2024/close')).toBeTruthy();
});

test('at 375px width the page has no horizontal scroll', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const data = realisticRegistry();
  data.entries.push(entry(99, 139, '2026-10-01', { subject: 'Un subiect foarte lung fără spații Adeverințăpentruunsubiectfoartefoartelungcarenusepoatetăia' }));
  await setupRegistry(page, SECRETARY, data);
  await page.goto('/dashboard/registry');
  await expect(page.getByTestId('registry-row').first()).toBeVisible();
  await page.getByRole('button', { name: 'Cere un număr' }).click();
  await expect(page.getByLabel('Pentru ce')).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('a slow answer for the previous year does not replace the selected year\'s rows', async ({ page }) => {
  await setupRegistry(page, SECRETARY);
  let release!: () => void;
  const released = new Promise<void>(resolve => { release = resolve; });
  let held = false;
  // Registered after setupRegistry, so it runs first: hold the first 2026 list, then let the fixture answer.
  await page.route(url => url.pathname.endsWith('/api/v1/registry') && url.searchParams.get('year') === '2026', async route => {
    if (!held) {
      held = true;
      await released;
    }
    await route.fallback();
  });
  await page.goto('/dashboard/registry');
  await expect.poll(() => held).toBe(true);

  await page.getByRole('button', { name: '2025' }).click();
  await expect(page.getByTestId('registry-row').first()).toContainText('Dan Vasile');
  release();
  // Give the held 2026 answer time to arrive; it must be dropped.
  await page.waitForTimeout(500);
  await expect(page.getByTestId('registry-row')).toHaveCount(2);
  await expect(page.getByTestId('registry-row').first()).toContainText('Dan Vasile');
});

test('without a clipboard the number is selected with a hint to copy it by hand', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
    document.execCommand = () => false;
  });
  await setupRegistry(page, SECRETARY);
  await page.goto('/dashboard/registry');
  await page.getByRole('button', { name: 'Cere un număr' }).click();
  await page.getByLabel('Pentru ce').fill('Adresă');
  await page.getByRole('button', { name: 'Cere numărul' }).click();
  await page.getByRole('button', { name: 'Copiază' }).click();

  await expect(page.getByText('Selectează numărul și copiază-l manual.')).toBeVisible();
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('Nr. 148 / 23.10.2026');
});
