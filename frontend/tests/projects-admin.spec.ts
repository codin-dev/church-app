import { expect, test } from '@playwright/test';
import { MANAGE, setup } from './projectsAdminFixtures';

test('lista arată proiectul, iar pagina proiectului cifrele, etapele și contribuțiile', async ({ page }) => {
  await setup(page, ['view_projects', 'manage_projects', 'manage_contributions']);
  await page.goto('/dashboard/projects/noua');
  const link = page.getByRole('complementary').getByRole('link', { name: 'Proiecte', exact: true });
  const group = page.getByRole('button', { name: 'Viața Bisericii' });
  await expect(group).toBeVisible();
  if ((await group.getAttribute('aria-expanded')) === 'false') await group.click();
  await link.click();
  await expect(page).toHaveURL(/\/dashboard\/projects$/);
  await expect(page.getByText('Clădirea nouă a bisericii')).toBeVisible();
  await expect(page.getByText('Public', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Proiect nou' })).toBeVisible();

  await page.getByRole('link', { name: /Clădirea nouă a bisericii/ }).click();
  await expect(page).toHaveURL(/\/dashboard\/projects\/1$/);
  await expect(page.getByText('612.450 lei').first()).toBeVisible();
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(7); // header + 6
  await expect(page.getByText('Colecta de duminică')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Adaugă contribuție' })).toBeVisible();
});

test('schimbarea vizibilității salvează doar câmpul schimbat și dezactivează linkul public', async ({ page }) => {
  const calls = await setup(page, ['view_projects', 'manage_projects', 'manage_contributions']);
  await page.goto('/dashboard/projects/1');
  await expect(page.getByRole('button', { name: 'Copiază link-ul public' })).toBeEnabled();
  await page.getByText('Doar membri', { exact: true }).click();
  await expect(page.getByText('Vizibilitatea a fost salvată.')).toBeVisible();
  expect(calls.find(c => c.path === '/projects/1')?.body).toEqual({ visibility: 'members' });
  const copy = page.getByRole('button', { name: 'Copiază link-ul public' });
  await expect(copy).toBeDisabled();
  await expect(page.getByText(/Link-ul public se poate copia doar când proiectul e „Public”/)).toBeVisible();
});

test('comutatorul „Pe pagina publică” al etapei trimite doar isPublic', async ({ page }) => {
  const calls = await setup(page, ['view_projects', 'manage_projects', 'manage_contributions']);
  await page.goto('/dashboard/projects/1');
  const toggle = page.getByRole('switch', { name: /Încălzirea/ });
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await toggle.click();
  await expect.poll(() => calls.find(c => c.path === '/projects/1/stages/5')?.body).toEqual({ isPublic: true });
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
});

test('utilizatorul doar cu view_projects nu vede butoanele de scriere', async ({ page }) => {
  await setup(page, ['view_projects']);
  await page.goto('/dashboard/projects');
  await expect(page.getByText('Clădirea nouă a bisericii')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Proiect nou' })).toHaveCount(0);
  await page.goto('/dashboard/projects/1');
  await expect(page.getByText('612.450 lei').first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Adaugă contribuție' })).toHaveCount(0);
});

test('clientul partajat acceptă un 204 fără corp (DELETE) și țintele tactile au cel puțin 48 px', async ({ page }) => {
  const { api } = await import('../src/lib/api');
  const original = globalThis.fetch;
  globalThis.fetch = (async () => new Response(null, { status: 204 })) as typeof fetch;
  try {
    expect(await api.delete('/projects/1')).toEqual({ success: true });
  } finally {
    globalThis.fetch = original;
  }

  await setup(page, ['view_projects', 'manage_projects']);
  await page.goto('/dashboard/projects/1');
  const targets = [
    page.getByRole('switch', { name: /Încălzirea/ }),
    page.getByRole('button', { name: 'Mută etapa mai sus' }).nth(1),
    page.getByRole('button', { name: 'Mută etapa mai jos' }).first(),
  ];
  for (const t of targets) {
    const box = await t.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(48);
    expect(box!.height).toBeGreaterThanOrEqual(48);
  }
});


test('etapă nouă cu țintă deschisă: pragurile se trimit sortate, cu praguri automate', async ({ page }) => {
  const calls = await setup(page, MANAGE);
  await page.goto('/dashboard/projects/1/etape/noua');
  await page.getByLabel('Numele etapei').fill('Dotările');
  await page.getByRole('button', { name: /Nu încă — strângem pas cu pas/ }).click();
  await expect(page.getByRole('button', { name: /Nu încă — strângem pas cu pas/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '+ Adaugă milestone' }).click();
  await page.getByLabel('Milestone 1: suma').fill('25.000');
  await page.getByLabel('Milestone 1: ce realizăm').fill('Paturi');
  await page.getByRole('button', { name: '+ Adaugă milestone' }).click();
  await page.getByLabel('Milestone 2: suma').fill('10000');
  await page.getByLabel('Milestone 2: ce realizăm').fill('Acoperiș');
  await expect(page.getByText('Următorul obiectiv: 10.000 lei — Acoperiș')).toBeVisible();
  await page.getByRole('button', { name: 'Salvează etapa' }).click();
  await expect.poll(() => calls.find(c => c.method === 'POST')?.body).toMatchObject({
    targetMode: 'open', autoThresholds: true,
    thresholds: [{ amount: 10000, label: 'Acoperiș' }, { amount: 25000, label: 'Paturi' }],
  });
  await expect(page).toHaveURL(/\/dashboard\/projects\/1$/);
});

test('țintă fixă fără sumă: eroarea apare lângă câmp și nu se trimite nimic', async ({ page }) => {
  const calls = await setup(page, MANAGE);
  await page.goto('/dashboard/projects/1/etape/noua');
  await page.getByLabel('Numele etapei').fill('Dotările');
  await page.getByRole('button', { name: /Da, o sumă fixă/ }).click();
  await page.getByRole('button', { name: 'Salvează etapa' }).click();
  await expect(page.locator('#stage-target-error')).toHaveText('Introdu suma necesară.');
  expect(calls.filter(c => c.method === 'POST')).toHaveLength(0);
});

test('zidul de cărămizi are implicit 1.000 lei pe cărămidă, iar suma acceptă 85.000 și zecimale cu virgulă', async ({ page }) => {
  const calls = await setup(page, MANAGE);
  await page.goto('/dashboard/projects/1/etape/noua');
  await page.getByRole('button', { name: /Da, o sumă fixă/ }).click();
  await page.getByRole('button', { name: /^Cărămizi/ }).click();
  await expect(page.getByLabel('Cât valorează o cărămidă')).toHaveValue('1000');
  await page.getByLabel('Numele etapei').fill('Zidul');
  await page.getByLabel('Suma necesară').fill('85.000,50');
  await page.getByRole('button', { name: 'Salvează etapa' }).click();
  await expect.poll(() => calls.find(c => c.method === 'POST')?.body).toMatchObject({
    targetMode: 'fixed', targetAmount: 85000.5, displayStyle: 'bricks', brickValue: 1000,
  });
});

test('ștergerea unei etape cu contribuții arată mesajul 409 al serverului', async ({ page }) => {
  await setup(page, MANAGE);
  await page.goto('/dashboard/projects/1/etape/4');
  await expect(page.getByLabel('Numele etapei')).toHaveValue('Grupurile sanitare');
  await page.getByRole('button', { name: 'Șterge etapa' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Șterge etapa' }).click();
  await expect(page.getByText('Etapa are contribuții. Mută-le sau arhivează proiectul.')).toBeVisible();
});

test('editarea unei etape trimite doar câmpurile schimbate', async ({ page }) => {
  const calls = await setup(page, MANAGE);
  await page.goto('/dashboard/projects/1/etape/4');
  await page.getByLabel('Numele etapei').fill('Băile');
  await page.getByRole('button', { name: 'Salvează etapa' }).click();
  await expect.poll(() => calls.find(c => c.path === '/projects/1/stages/4')?.body).toEqual({ title: 'Băile' });
});

test('„Anulează” stă înaintea lui „Salvează etapa”, iar o etapă nemodificată nu trimite nicio cerere', async ({ page }) => {
  const calls = await setup(page, MANAGE);
  await page.goto('/dashboard/projects/1/etape/4');
  const cancel = page.getByRole('button', { name: 'Anulează' });
  const save = page.getByRole('button', { name: 'Salvează etapa' });
  const del = page.getByRole('button', { name: 'Șterge etapa' });
  const [d, c, s] = [await del.boundingBox(), await cancel.boundingBox(), await save.boundingBox()];
  expect(d!.x).toBeLessThan(c!.x);
  expect(c!.x).toBeLessThan(s!.x);
  const order = await page.locator('form button[type=button], form button[type=submit]').evaluateAll(
    els => els.map(e => e.textContent).filter(t => ['Șterge etapa', 'Anulează', 'Salvează etapa'].includes(t ?? '')));
  expect(order).toEqual(['Șterge etapa', 'Anulează', 'Salvează etapa']);
  await save.click();
  await expect(page).toHaveURL(/\/dashboard\/projects\/1$/);
  expect(calls.filter(c => c.path === '/projects/1/stages/4')).toHaveLength(0);
});

test('contribuție individuală: suma „500,50”, membrul din căutare, transfer bancar → corpul cererii și redirecționare', async ({ page }) => {
  const calls = await setup(page, MANAGE);
  await page.goto('/dashboard/projects/1/contributii/noua');
  await expect(page.getByText('Numele membrilor nu apar niciodată public.')).toBeVisible();
  await page.getByLabel('Suma').fill('500,50');
  await page.getByRole('combobox', { name: 'Membru' }).fill('Popescu');
  await page.getByRole('option', { name: 'Popescu Ion' }).click();
  await page.getByLabel('Transfer bancar').check();
  await page.getByRole('button', { name: 'Salvează', exact: true }).click();
  await expect.poll(() => calls.find(c => c.method === 'POST' && c.path.endsWith('/contributions'))?.body).toMatchObject({
    kind: 'individual', amount: 500.5, memberId: 12, method: 'transfer', stageId: 4, description: null, envelopeCount: null,
  });
  await expect(page).toHaveURL(/\/dashboard\/projects\/1$/);
});

test('colectă cu 27 de plicuri: fără memberId și method', async ({ page }) => {
  const calls = await setup(page, MANAGE);
  await page.goto('/dashboard/projects/1/contributii/noua');
  await page.getByRole('button', { name: 'Sumă colectată (colectă)' }).click();
  await page.getByLabel('Suma').fill('4.300');
  await page.getByLabel('Câte plicuri').fill('27');
  await page.getByRole('button', { name: 'Salvează', exact: true }).click();
  await expect.poll(() => calls.find(c => c.method === 'POST')?.body).toMatchObject({
    kind: 'aggregate', amount: 4300, envelopeCount: 27, memberId: null, method: null, description: 'Colecta de duminică',
  });
});

test('„Salvează și adaugă alta” golește suma, păstrează data și etapa', async ({ page }) => {
  const calls = await setup(page, MANAGE);
  await page.goto('/dashboard/projects/1/contributii/noua');
  await page.getByLabel('Data').fill('2026-10-05');
  await page.getByLabel('Pentru').selectOption({ label: 'Încălzirea' });
  await page.getByLabel('Suma').fill('100');
  await page.getByLabel('Numerar').check();
  await page.getByRole('button', { name: 'Salvează și adaugă alta' }).click();
  await expect(page.getByText('Contribuția a fost salvată.')).toBeVisible();
  await expect(page.getByLabel('Suma')).toHaveValue('');
  await expect(page.getByLabel('Data')).toHaveValue('2026-10-05');
  await expect(page.getByLabel('Pentru')).toHaveValue('5');
  await expect(page).toHaveURL(/contributii\/noua$/);
  expect(calls.filter(c => c.method === 'POST')).toHaveLength(1);
});

test('etapă finalizată: apare avertismentul; fără metodă și sumă nu se trimite nimic', async ({ page }) => {
  const calls = await setup(page, MANAGE);
  await page.goto('/dashboard/projects/1/contributii/noua');
  await expect(page.getByText('Această etapă este finalizată.')).toHaveCount(0);
  await page.getByLabel('Pentru').selectOption({ label: 'Fundația (finalizată)' });
  await expect(page.getByText('Această etapă este finalizată. Contribuția se va adăuga totuși la ea.')).toBeVisible();
  await page.getByRole('button', { name: 'Salvează', exact: true }).click();
  await expect(page.locator('#contribution-amount-error')).toHaveText('Introdu suma.');
  await expect(page.locator('#contribution-method-error')).toHaveText('Alege cum a fost dată contribuția.');
  expect(calls.filter(c => c.method === 'POST')).toHaveLength(0);
});

test('lista: filtrul „Colectă” trimite kind=aggregate; ștergerea din editare trimite DELETE', async ({ page }) => {
  const calls = await setup(page, MANAGE);
  await page.goto('/dashboard/projects/1/contributii');
  await expect(page.getByText('Colecta de duminică').first()).toBeVisible();
  await page.getByLabel('Tipul').selectOption('aggregate');
  await expect.poll(() => calls.some(c => c.path === '/projects/1/contributions' && c.search?.includes('kind=aggregate'))).toBe(true);
  await page.goto('/dashboard/projects/1/contributii/7');
  await expect(page.getByLabel('Suma')).toHaveValue('500');
  const order = await page.locator('form button').evaluateAll(els => els.map(e => e.textContent?.trim()).filter(t => ['Șterge contribuția', 'Anulează', 'Salvează'].includes(t ?? '')));
  expect(order).toEqual(['Șterge contribuția', 'Anulează', 'Salvează']);
  await page.getByRole('button', { name: 'Șterge contribuția' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Șterge contribuția' }).click();
  await expect.poll(() => calls.find(c => c.method === 'DELETE' && c.path === '/projects/1/contributions/7')).toBeTruthy();
  await expect(page).toHaveURL(/contributii$/);
});

test('editarea unei contribuții trimite doar câmpurile schimbate; nemodificată nu trimite nimic', async ({ page }) => {
  const calls = await setup(page, MANAGE);
  await page.goto('/dashboard/projects/1/contributii/7');
  await page.getByRole('button', { name: 'Salvează', exact: true }).click();
  await expect(page).toHaveURL(/contributii$/);
  expect(calls.filter(c => c.method === 'PUT')).toHaveLength(0);
  await page.goto('/dashboard/projects/1/contributii/7');
  await page.getByLabel('Suma').fill('750,25');
  await page.getByRole('button', { name: 'Salvează', exact: true }).click();
  await expect.poll(() => calls.find(c => c.method === 'PUT' && c.path === '/projects/1/contributions/7')?.body).toEqual({ amount: 750.25 });
});

test('fără manage_contributions formularul nu se deschide', async ({ page }) => {
  await setup(page, ['view_projects']);
  await page.goto('/dashboard/projects/1/contributii/noua');
  await expect(page.getByText('Acces Interzis')).toBeVisible();
});

test('după „Salvează și adaugă alta” membrul e gol, fără listă și fără căutare nouă, iar focusul e pe Suma', async ({ page }) => {
  const calls = await setup(page, MANAGE);
  await page.goto('/dashboard/projects/1/contributii/noua');
  await page.getByLabel('Suma').fill('100');
  await page.getByRole('combobox', { name: 'Membru' }).fill('Popescu');
  await page.getByRole('option', { name: 'Popescu Ion' }).click();
  await page.getByLabel('Numerar').check();
  const searches = () => calls.filter(c => c.path === '/members/search').length;
  const before = searches();
  await page.getByRole('button', { name: 'Salvează și adaugă alta' }).click();
  await expect(page.getByText('Contribuția a fost salvată.')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Membru' })).toHaveValue('');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(page.getByLabel('Suma')).toBeFocused();
  await page.waitForTimeout(600); // longer than the 300 ms debounce
  await expect(page.getByRole('listbox')).toHaveCount(0);
  expect(searches()).toBe(before);
});

test('vizibilitatea are radiouri cu numele în română', async ({ page }) => {
  await setup(page, MANAGE);
  await page.goto('/dashboard/projects/1');
  await expect(page.getByRole('radio', { name: 'Public' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Doar membri' })).not.toBeChecked();
  await expect(page.getByRole('radio', { name: 'Draft' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'members' })).toHaveCount(0);
});

test('formularul proiectului: „Arhivează” în stânga, apoi „Renunță”, cu „Salvează” ultimul', async ({ page }) => {
  await setup(page, MANAGE);
  await page.goto('/dashboard/projects/1');
  await page.getByRole('button', { name: 'Editează proiectul' }).click();
  const names = await page.locator('form button').allInnerTexts();
  expect(names.map(n => n.trim())).toEqual(['Arhivează proiectul', 'Renunță', 'Salvează']);
  await expect(page.getByRole('button', { name: 'Reactivează proiectul' })).toHaveCount(0);
});

test('un proiect arhivat se poate reactiva', async ({ page }) => {
  const calls = await setup(page, MANAGE, { status: 'archived', visibility: 'draft' });
  await page.goto('/dashboard/projects/1');
  await page.getByRole('button', { name: 'Editează proiectul' }).click();
  await expect(page.getByRole('button', { name: 'Arhivează proiectul' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Reactivează proiectul' }).click();
  await expect(page.getByText('Proiectul a fost reactivat.')).toBeVisible();
  expect(calls.find(c => c.method === 'PUT' && c.path === '/projects/1')?.body).toEqual({ status: 'active' });
});

test('lista contribuțiilor cere manage_contributions', async ({ page }) => {
  const calls = await setup(page, ['view_projects']);
  await page.goto('/dashboard/projects/1/contributii');
  await expect(page.getByText('Acces Interzis')).toBeVisible();
  expect(calls.filter(c => c.path === '/projects/1/contributions')).toHaveLength(0);
});


test('project stage controls fit a phone without horizontal scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await setup(page, MANAGE);
  await page.goto('/dashboard/projects/1');
  const move = page.getByRole('button', { name: 'Mută etapa mai sus' }).first();
  await expect(move).toBeVisible();
  expect(await move.evaluate(button => button.getBoundingClientRect().right)).toBeLessThanOrEqual(375);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
