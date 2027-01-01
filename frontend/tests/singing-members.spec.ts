import { expect, test } from '@playwright/test';

test('a leader can load, search and add a singer without putting filters in the URL', async ({ page }) => {
  const user = { id: 7, roles: ['admin'], permissions: [], email: 'test@example.com' };
  await page.addInitScript(user => {
    const payload = { ...user, userId: user.id, exp: Math.floor(Date.now() / 1000) + 3600 };
    localStorage.setItem('accessToken', 'e30.' + btoa(JSON.stringify(payload)) + '.signature');
  }, user);
  const member = { id: 23, full_name: 'Ana Exemplu', gender: 'F' };
  let saved = false;
  await page.route('**/api/v1/**', async route => {
    const req = route.request();
    const url = new URL(req.url());
    let data: unknown = {};
    if (url.pathname.endsWith('/auth/me')) data = user;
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
