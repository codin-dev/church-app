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
  await page.goto('/dashboard/cantari/singers');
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
