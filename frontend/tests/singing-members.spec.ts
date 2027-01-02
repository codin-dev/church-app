import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  const user = { id: 7, roles: ['admin'], permissions: [], email: 'test@example.com' };
  await page.addInitScript(user => {
    const payload = { ...user, userId: user.id, exp: Math.floor(Date.now() / 1000) + 3600 };
    localStorage.setItem('accessToken', 'e30.' + btoa(JSON.stringify(payload)) + '.signature');
  }, user);
  await page.route('**/auth/me', route => route.fulfill({ json: { success: true, data: user } }));
});

test('a leader can load, search and add a singer without putting filters in the URL', async ({ page }) => {
  const member = { id: 23, full_name: 'Ana Exemplu', gender: 'F' };
  let saved = false;
  await page.route('**/api/v1/**', async route => {
    const req = route.request();
    const url = new URL(req.url());
    let data: unknown = {};
    if (url.pathname.endsWith('/auth/me')) return route.fallback();
    if (url.pathname.endsWith('/singing/schedules/list')) data = [];
    if (url.pathname.endsWith('/singing/singers')) {
      if (req.method() === 'PUT') {
        expect(req.postDataJSON()).toMatchObject({ member_id: member.id, lead: true });
        saved = true;
      }
      data = saved ? [{ member_id: member.id, member_name: member.full_name, lead: true }] : [];
    }
    if (url.pathname.endsWith('/members/search')) {
      expect(req.method()).toBe('POST');
      expect(url.search).toBe('');
      const body = req.postDataJSON();
      expect(body.limit).toBe('100');
      data = { members: body.search === 'Ana' ? [member] : [{ id: 24, full_name: 'Dan Exemplu', gender: 'M' }] };
    }
    await route.fulfill({ json: { success: true, data } });
  });
  await page.goto('/dashboard/cantari/programari');
  await expect(page.getByRole('link', { name: 'Cântăreți', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Gestionează cântăreții' }).click();
  await expect(page.getByRole('link', { name: 'Înapoi la programări' })).toBeVisible();
  await page.getByRole('button', { name: /Adaugă persoană/ }).click();
  await expect(page.getByRole('option', { name: 'Dan Exemplu (M)' })).toBeAttached();
  await page.getByPlaceholder('Caută membru...').fill(' Ana ');
  await page.getByLabel('Rezultatele căutării').selectOption('23');
  await page.getByRole('button', { name: 'Salvează' }).click();
  await expect(page.getByText(member.full_name, { exact: true })).toBeVisible();
});

test('a saved vocal-only plan explains the absence of accompaniment even for multi-role singers', async ({ page }) => {
  const teamPlan = {
    start: '2027-01-03', end: '2027-01-03', days: [{ dayOfWeek: 0, services: ['Dimineata'] }],
    lead: 1, backup: 0, organ: false, primaryOrganistId: 1, exceptions: [{ id: 2, date: '2027-01-03', service: '' }],
  };
  const teamView = {
    people: [
      { id: 1, name: 'Ana Exemplu', lead: true, backup: false, organ: true },
      { id: 2, name: 'Dan Exemplu', lead: true, backup: false, organ: true },
    ],
    teams: [{ date: teamPlan.start, service: 'Dimineata', seats: [{ role: 'lead', member: 1, candidates: [1] }] }],
  };
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/me')) return route.fallback();
    const data = path.endsWith('/singing/schedules/4') ? {
      title: 'Cântări', status: 'draft', start_date: teamPlan.start, end_date: teamPlan.end, config: { teamPlan }, teamView,
    } : {};
    return route.fulfill({ json: { success: true, data } });
  });
  await page.goto('/dashboard/cantari/programari/4');
  await expect(page.getByText('Fără acompaniament')).toBeVisible();
  await expect(page.getByText('1 persoană pe serviciu')).toBeVisible();
  const summary = page.getByText('Configurația inițială');
  const role = page.getByText('1 voce principală', { exact: true });
  await expect(role).toBeHidden();
  await summary.click();
  await expect(role).toBeVisible();
  await page.getByText('Absențe adăugate la generare (1)').click();
  await expect(page.getByText(/Dan Exemplu · .*Toată ziua/)).toBeVisible();
  await summary.click();
  await expect(role).toBeHidden();
  await expect(page.getByText('Fără acompaniament')).toBeVisible();
  await page.getByRole('button', { name: 'Statistici', exact: true }).click();
  await expect(page.getByRole('columnheader', { name: /Voce principală/ })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /Acompaniament/ })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByText(/Voce principală 1/)).toBeVisible();
  await expect(page.getByText(/Acompaniament 0/)).toHaveCount(0);
});

test('regeneration previews changes repeatedly and only replaces the original draft on save', async ({ page }) => {
  const plan = {
    start: '2027-01-03', end: '2027-01-03', days: [{ dayOfWeek: 0, services: ['Seara'] }],
    lead: 1, backup: 0, organ: false, exceptions: [],
  };
  const people = ['Ana', 'Dan'].map((name, i) => ({ id: i + 1, name, lead: !i, backup: false, organ: !!i }));
  const voice = { role: 'lead', member: 1, candidates: [1] };
  const instrument = { role: 'organ', member: 2, candidates: [2] };
  let saved = false;
  let previews = 0;
  const view = (organ: boolean) => ({ people, teams: [
    { date: plan.start, service: 'Seara', seats: organ ? [voice, instrument] : [voice] },
  ] });
  await page.route('**/api/v1/**', async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path.endsWith('/auth/me')) return route.fallback();
    let data: unknown = {};
    if (path.endsWith('/singing/schedules/4')) data = {
      id: 4, title: 'Test', status: 'draft', updated_at: 'v1', start_date: plan.start, end_date: plan.end,
      config: { teamPlan: { ...plan, organ: saved } }, teamView: view(saved),
    };
    if (path.endsWith('/singing/singers')) data = people.map(p => ({ ...p, member_id: p.id, member_name: p.name }));
    if (path.endsWith('/teams/preview')) {
      previews++;
      expect(req.postDataJSON().plan).toMatchObject({ ...plan, organ: true });
      data = view(true);
    }
    if (path.endsWith('/teams/4')) {
      expect(req.method()).toBe('PUT');
      expect(req.postDataJSON()).toMatchObject({ regenerate: true, version: 'v1', selections: [[1, 2]], plan: { ...plan, organ: true } });
      saved = true;
      data = { id: 4 };
    }
    await route.fulfill({ json: { success: true, data } });
  });
  await page.goto('/dashboard/cantari/programari/4');
  const regenerate = page.getByRole('button', { name: 'Regenerează', exact: true });
  await regenerate.click();
  const accompaniment = page.getByRole('switch', { name: 'Include acompaniament' });
  await expect(accompaniment).toBeEnabled();
  await accompaniment.press('Space');
  await page.getByText('Generează echipele').click();
  await regenerate.click();
  const replace = page.getByText('Înlocuiește ciorna', { exact: true });
  await expect(replace).toBeEnabled();
  expect(previews).toBe(2);
  expect(saved).toBe(false);
  await replace.click();
  await expect(page.getByText('Configurația inițială')).toBeVisible();
  await expect(page.getByText('Acompaniament prin rotație')).toBeVisible();
  expect(saved).toBe(true);
});

test('a schedule can use a local selection in the existing setup and reopen it when regenerating', async ({ page }) => {
  const people = ['Ana Exemplu', 'Dan Exemplu', 'Mara Exemplu'].map((name, i) => ({
    id: i + 1, name, lead: true, backup: !i, organ: i === 1,
  }));
  const singers = people.map(person => ({ ...person, member_id: person.id, member_name: person.name }));
  const teamPlan = {
    start: '2027-01-03', end: '2027-01-03', days: [{ dayOfWeek: 0, services: ['Seara'] }],
    lead: 1, backup: 0, organ: true, exceptions: [], singerIds: [1, 3],
  };
  const previews: number[][] = [];
  await page.route('**/api/v1/**', async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path.endsWith('/auth/me')) return route.fallback();
    let data: unknown = {};
    if (path.endsWith('/singing/singers')) data = singers;
    if (path.endsWith('/teams/preview')) {
      const plan = req.postDataJSON().plan;
      previews.push(plan.singerIds);
      data = { people: people.filter(p => plan.singerIds.includes(p.id)), teams: [] };
    }
    if (path.endsWith('/singing/schedules/4')) data = {
      id: 4, title: 'Test', status: 'draft', updated_at: 'v1', start_date: teamPlan.start, end_date: teamPlan.end,
      config: { teamPlan }, teamView: { people: [people[0], people[2]], teams: [] },
    };
    return route.fulfill({ json: { success: true, data } });
  });

  await page.goto('/dashboard/cantari/programari/new');
  const selector = page.getByText('Cântăreți pentru această programare', { exact: true });
  const generate = page.getByRole('button', { name: /Generează echipele/ });
  const ana = page.getByRole('checkbox', { name: 'Ana Exemplu' });
  const dan = page.getByRole('checkbox', { name: 'Dan Exemplu' });
  await expect(page.getByText('3 din 3 selectați')).toBeVisible();
  await expect(ana).toBeHidden();
  await expect(generate).toBeEnabled();
  await selector.click();
  await expect(dan).toBeChecked();
  await page.getByRole('radio', { name: 'Cu titular' }).press('Space');
  await page.getByLabel('Titular la acompaniament').selectOption('2');
  await dan.uncheck();
  await expect(page.getByText('2 din 3 selectați')).toBeVisible();
  await expect(page.getByLabel('Titular la acompaniament')).toBeHidden();
  await expect(page.getByText(/Nicio persoană selectată nu are rol de acompaniament/)).toBeVisible();
  await generate.click();
  await expect(page.getByText('Cântăreți selectați (2)')).toBeVisible();

  await page.goto('/dashboard/cantari/programari/4');
  await page.getByRole('button', { name: 'Regenerează', exact: true }).click();
  await expect(page.getByText('2 din 3 selectați')).toBeVisible();
  await selector.click();
  await expect(dan).not.toBeChecked();
  await dan.check();
  await expect(page.getByText('3 din 3 selectați')).toBeVisible();
  await page.getByRole('button', { name: 'Deselectează-i pe toți' }).click();
  await expect(generate).toBeDisabled();
  await page.getByRole('button', { name: 'Selectează-i pe toți', exact: true }).click();
  await expect(ana).toBeChecked();
  await ana.uncheck();
  await generate.click();
  await expect(page.getByText('Cântăreți selectați (2)')).toBeVisible();
  expect(previews).toEqual([[1, 3], [2, 3]]);
});
