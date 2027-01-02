import { expect, test, type Page } from '@playwright/test';

const permissions = ['view_dashboard', 'view_members', 'view_registrations', 'approve_certificates', 'approve_account_claims'];
const stats = {
  totalMembers: 5, registeredMembers: 3, relatives: 2, formerMembers: 4,
  pendingRegistrations: 1, pendingCertificates: 1, pendingAccountClaims: 1, reportsGenerated: 0,
};

async function setup(page: Page, grants: string[]) {
  const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
    userId: 1, email: 'member@example.com', roles: ['member'], permissions: grants, exp: 4102444800,
  })}.sig`;
  await page.addInitScript(value => localStorage.setItem('accessToken', value), token);
  await page.route(url => url.pathname.includes('/api/v1/'), route => {
    const path = new URL(route.request().url()).pathname.replace(/^.*\/api\/v1/, '');
    let data: unknown = [];
    if (path === '/dashboard/statistics') data = stats;
    if (path === '/members/search') data = { members: [], pagination: { total: 0, totalPages: 1, page: 1, limit: 20 } };
    if (path === '/registrations') data = [{
      id: 1, first_name: 'Exemplu', last_name: 'Înregistrare', gender: 'M', birth_date: '1980-01-01',
      status: 'pending', submitted_at: '2020-12-30T10:00:00Z',
    }];
    if (path === '/certificates/requests/with-certificates') data = [{
      id: 2, member_id: 1, member_full_name: 'Exemplu Adeverință', certificate_type: 'membership',
      status: 'pending', request_source: 'member', requested_at: '2020-12-30T10:00:00Z', certificate: null,
    }];
    return route.fulfill({ json: { success: true, data } });
  });
  await page.setViewportSize({ width: 1280, height: 900 });
}

test('member statistic cards open the correctly filtered list and send the filters in the search body', async ({ page }) => {
  await setup(page, permissions);

  for (const { label, type, status, registered } of [
    { label: 'Membri Înregistrați Activi', type: 'members', status: 'active', registered: 'true' },
    { label: 'Aparținători Activi', type: 'relatives', status: 'active', registered: 'false' },
    { label: 'Foști Membri', type: 'all', status: 'inactive', registered: undefined },
  ]) {
    await page.goto('/dashboard');
    const card = page.getByRole('main').getByRole('link', { name: new RegExp(label) });
    await expect(card).toBeVisible();
    const search = page.waitForRequest(request => request.url().endsWith('/members/search') && request.method() === 'POST');
    await card.click();
    const body = (await search).postDataJSON();
    expect(body.memberStatus).toBe(status);
    expect(body.isRegistered).toBe(registered);
    await expect(page.getByLabel('Tip membru')).toHaveValue(type);
    await expect(page.getByLabel('Status membru')).toHaveValue(status);
  }

  await page.getByRole('button', { name: 'Resetează filtrele' }).click();
  await expect(page.getByLabel('Tip membru')).toHaveValue('members');
  await expect(page.getByLabel('Status membru')).toHaveValue('active');
});

test('pending request cards show all years, including outstanding requests from older years', async ({ page }) => {
  await setup(page, permissions);
  const main = page.getByRole('main');

  await page.goto('/dashboard');
  await main.getByRole('link', { name: /Cereri Înregistrare/ }).click();
  await expect(main.getByRole('button', { name: 'În Așteptare', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('button', { name: 'Toți anii' })).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByText('Exemplu Înregistrare')).toBeVisible();

  await page.goto('/dashboard');
  const requested = page.waitForRequest(request => request.url().includes('/certificates/requests/with-certificates?status=pending'));
  await main.getByRole('link', { name: /Cereri Adeverințe/ }).click();
  await requested;
  await expect(main.getByRole('button', { name: 'În așteptare', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('button', { name: 'Toți anii' })).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByText('Exemplu Adeverință', { exact: true }).filter({ visible: true })).toBeVisible();

  await page.goto('/dashboard');
  await main.getByRole('link', { name: /Cereri Activare/ }).click();
  await expect(page).toHaveURL(/\/dashboard\/account-claims$/);
});

test('statistics without the appropriate permissions are not links', async ({ page }) => {
  await setup(page, ['view_dashboard', 'view_certificates']);
  await page.goto('/dashboard');
  const main = page.getByRole('main');
  await expect(main.getByText('Membri Înregistrați Activi')).toBeVisible();
  for (const label of ['Membri Înregistrați Activi', 'Aparținători Activi', 'Foști Membri', 'Cereri Înregistrare', 'Cereri Adeverințe', 'Cereri Activare']) {
    await expect(main.getByRole('link', { name: new RegExp(label) })).toHaveCount(0);
  }
});

test('the member portal profile and certificate cards are links across their entire surface', async ({ page }) => {
  await setup(page, []);
  await page.goto('/dashboard');
  const main = page.getByRole('main');
  await main.getByRole('link', { name: /Profilul Meu/ }).getByRole('heading', { name: 'Profilul Meu' }).click();
  await expect(page).toHaveURL(/\/dashboard\/profile$/);
  await page.goto('/dashboard');
  await main.getByRole('link', { name: /Adeverințele Mele/ }).getByRole('heading', { name: 'Adeverințele Mele' }).click();
  await expect(page).toHaveURL(/\/dashboard\/requests$/);
});
