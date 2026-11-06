import { expect, test, type Page, type Route } from '@playwright/test';

// The sidebar decides what to show from permissions; only the admin role is special.

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const tokenFor = (roles: string[], permissions: string[]) =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ userId: 1, email: 'a@b.ro', roles, permissions, exp: 4102444800 })}.sig`;

async function signInAs(page: Page, roles: string[], permissions: string[]) {
  await page.addInitScript(t => {
    localStorage.setItem('accessToken', t);
    localStorage.removeItem('menuExpandedCategories');
  }, tokenFor(roles, permissions));
  await page.route(
    url => url.pathname.includes('/api/v1/'),
    async (route: Route) => {
      const path = new URL(route.request().url()).pathname.replace(/^.*\/api\/v1/, '');
      if (path === '/auth/me') {
        return route.fulfill({ json: { success: true, data: { id: 1, email: 'a@b.ro', roles, permissions } } });
      }
      return route.fulfill({ json: { success: true, data: [] } });
    },
  );
  await page.goto('/dashboard/profile');
}

const sidebar = (page: Page) => page.locator('aside, nav').first();

test('a custom role with secretariat permissions sees certificate requests but not "my certificates"', async ({ page }) => {
  await signInAs(page, ['secretariat_helper'], ['view_members', 'issue_certificates']);
  const nav = sidebar(page);
  await expect(nav.getByRole('button', { name: /Secretariat/ })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Cereri Adeverințe' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Adeverințele Mele' })).toHaveCount(0);
});

test('a member sees "my certificates" and no secretariat', async ({ page }) => {
  await signInAs(page, ['member'], ['view_certificates']);
  const nav = sidebar(page);
  await expect(nav.getByRole('link', { name: 'Adeverințele Mele' })).toBeVisible();
  await expect(nav.getByRole('button', { name: /Secretariat/ })).toHaveCount(0);
});

test('an admin without any listed permission sees every category, including users and access', async ({ page }) => {
  await signInAs(page, ['admin'], []);
  const nav = sidebar(page);
  for (const name of ['Secretariat', 'Viața Bisericii', 'Resurse', 'Setări']) {
    await expect(nav.getByRole('button', { name: new RegExp(name) })).toBeVisible();
  }
  await nav.getByRole('button', { name: /Setări/ }).click();
  await expect(nav.getByRole('link', { name: 'Utilizatori și acces' })).toBeVisible();
});
