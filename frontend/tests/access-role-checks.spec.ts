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
  await expect(nav.getByRole('link', { name: 'Cereri de adeverințe' })).toBeVisible();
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
  for (const name of ['Secretariat', 'Viața bisericii', 'Resurse', 'Setări']) {
    await expect(nav.getByRole('button', { name: new RegExp(name) })).toBeVisible();
  }
  await nav.getByRole('button', { name: /Setări/ }).click();
  await expect(nav.getByRole('link', { name: 'Utilizatori și acces' })).toBeVisible();
});

test('search respects permissions and restores expanded sections after clearing', async ({ page }) => {
  await signInAs(page, ['member'], ['view_certificates']);
  const menu = sidebar(page);
  const input = menu.getByLabel('Caută în meniu');
  await expect(input).toBeVisible();
  await page.keyboard.press('/');
  await expect(input).toBeFocused();
  await input.fill('adeverinte');
  await expect(menu.getByRole('link')).toHaveCount(1);
  await expect(menu.getByRole('link', { name: 'Adeverințele mele' })).toBeVisible();
  await input.fill('utilizatori');
  await expect(menu.getByText(/Niciun rezultat/)).toBeVisible();
  await input.press('Escape');
  await expect(menu.getByRole('button', { name: 'Contul meu' })).toHaveAttribute('aria-expanded', 'true');
});

test('rail search expands, navigates with the keyboard and keeps the section active', async ({ page }) => {
  await signInAs(page, ['admin'], []);
  const menu = sidebar(page);
  await menu.getByRole('button', { name: 'Restrânge meniul' }).click();
  await menu.getByRole('button', { name: 'Caută în meniu' }).click();
  const input = menu.getByRole('textbox');
  await expect(input).toBeFocused();
  await input.fill('adeverinte');
  await expect(menu.getByRole('link', { name: 'Modele adeverințe' })).toBeVisible();
  await input.press('ArrowDown');
  await expect(menu.getByRole('link', { name: 'Cereri de adeverințe' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(input).toBeFocused();
  await input.press('Enter');
  await expect(page).toHaveURL(/\/dashboard\/requests$/);
  await page.goto('/dashboard/certificates/request');
  await expect(menu.locator('[aria-current="page"]')).toHaveText('Cereri de adeverințe');
});

for (const colorScheme of ['dark', 'light'] as const) {
  test(`mobile drawer closes and restores focus in ${colorScheme} mode`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 700 });
    await page.emulateMedia({ colorScheme });
    await signInAs(page, ['admin'], []);
    const trigger = page.getByRole('button', { name: 'Deschide meniul' });
    await expect(sidebar(page)).toBeHidden();
    await trigger.click();
    const drawer = page.getByRole('dialog', { name: 'Meniu principal' });
    await expect(drawer.getByRole('button', { name: 'Închide meniul' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(drawer.getByRole('button').last()).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(drawer.getByRole('button', { name: 'Închide meniul' })).toBeFocused();
    const input = drawer.getByRole('textbox');
    await input.fill('adeverinte');
    await expect(drawer.getByRole('link')).toHaveCount(2);
    await input.press('Escape');
    await expect(input).toHaveValue('');
    await input.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(trigger).toBeFocused();
  });
}

test('long menus scroll independently and keep the search field in view', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInAs(page, ['admin'], []);
  const menu = sidebar(page);
  const links = menu.getByRole('navigation', { name: 'Pagini' });
  const down = menu.getByRole('button', { name: 'Derulează meniul în jos' });
  await expect(down).toBeVisible();
  const top = await page.evaluate(() => window.scrollY);
  await down.click();
  await expect.poll(() => links.evaluate(nav => nav.scrollTop)).toBeGreaterThan(0);
  await links.hover();
  await page.mouse.wheel(0, 1500);
  await expect(down).toBeHidden();
  await expect(menu.getByRole('button', { name: 'Setări' })).toBeInViewport();
  await expect(menu.getByRole('textbox')).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBe(top);
  await menu.getByRole('textbox').fill('utilizatori');
  await expect(menu.getByRole('link', { name: 'Utilizatori și acces' })).toBeInViewport();
  await expect(menu.getByRole('button', { name: /Derulează meniul/ })).toHaveCount(0);
});
