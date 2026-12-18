import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function setupAuthenticatedMember(page: Page, roles = ['member']) {
  await page.addInitScript((userRoles) => {
    const payload = {
      userId: 7,
      email: 'ana@example.ro',
      roles: userRoles,
      permissions: [],
      exp: Math.floor(Date.now() / 1000) + 3600,
    };
    const encodedPayload = btoa(JSON.stringify(payload))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    localStorage.setItem('accessToken', `e30.${encodedPayload}.signature`);
  }, roles);
  // The app re-reads live roles from /auth/me; the fake token would be rejected by a real server.
  await page.route('**/auth/me', async route => {
    await route.fulfill({ json: { success: true, data: { id: 7, email: 'ana@example.ro', roles, permissions: [] } } });
  });
  await page.route('**/profile/me', async route => {
    await route.fulfill({ json: { success: true, data: { id: 12, fullName: 'Ana Popescu' } } });
  });
  // Default: no linked children (tests that need some register their own route afterwards).
  await page.route('**/profile/me/children/*', async route => {
    await route.fulfill({ json: { success: true, data: { childNames: [] } } });
  });
}

test('authorized requesters choose a member before choosing a certificate', async ({ page }) => {
  await setupAuthenticatedMember(page, ['admin']);
  await page.route('**/members/search', async route => {
    await route.fulfill({
      json: {
        success: true,
        data: {
          members: [
            { id: 12, full_name: 'Ana Popescu', email: 'ana@example.ro', phone_number: null },
            { id: 13, full_name: 'Mihai Ionescu', email: 'mihai@example.ro', phone_number: null },
          ],
          pagination: { total: 2, page: 1, totalPages: 1, limit: 1000 },
        },
      },
    });
  });
  await page.route('**/profile/me/children/13', async route => {
    await route.fulfill({ json: { success: true, data: { childNames: ['Luca Ionescu'] } } });
  });

  await page.goto('/dashboard/certificates/request');

  await expect(page.getByLabel('Pentru cine soliciți adeverința?')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ce adeverință îți trebuie?' })).toBeVisible();
  const pageText = await page.getByRole('main').last().innerText();
  expect(pageText.indexOf('Pentru cine soliciți adeverința?'))
    .toBeLessThan(pageText.indexOf('Ce adeverință îți trebuie?'));

  await page.getByLabel('Pentru cine soliciți adeverința?').fill('Mihai');
  await page.getByRole('button', { name: /Mihai Ionescu/ }).click();
  await page.getByRole('button', { name: /Adeverință pentru școală/ }).first().click();
  await page.getByRole('button', { name: /Continuă/ }).click();
  await page.getByRole('button', { name: 'Afișează lista copiilor' }).click();
  await expect(page.getByRole('option', { name: 'Luca Ionescu' })).toBeVisible();
});

test('an authenticated member can request a school certificate without contact verification', async ({ page }) => {
  let submittedRequest: Record<string, unknown> | undefined;

  await setupAuthenticatedMember(page);
  await page.route('**/profile/me/children/12', async route => {
    await route.fulfill({
      json: { success: true, data: { childNames: ['Maria Popescu', 'Andrei Popescu'] } },
    });
  });
  await page.route('**/certificates/requests', async route => {
    submittedRequest = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { success: true, data: { id: 314 } } });
  });

  await page.goto('/dashboard/certificates/request');
  await expect(page.getByRole('heading', { name: 'Solicită o adeverință' })).toBeVisible();
  await expect(page.getByLabel(/Număr de telefon|Cod de verificare/)).toHaveCount(0);
  await expect(page.getByLabel('Pentru cine soliciți adeverința?')).toHaveCount(0);
  await expect(page.getByText('Ana Popescu')).toBeVisible();

  await page.getByRole('button', { name: /Adeverință pentru școală/ }).first().click();
  await page.getByRole('button', { name: /Continuă/ }).click();
  await page.getByRole('button', { name: 'Afișează lista copiilor' }).click();
  await page.getByRole('option', { name: 'Maria Popescu' }).click();
  await page.getByText('Fată', { exact: true }).click();
  await page.getByLabel('Numele școlii publice').fill('Școala Gimnazială nr. 5');
  await page.getByLabel('Clasa copilului').fill('a V-a B');
  await page.getByRole('button', { name: /Verifică cererea/ }).click();

  await expect(page.getByText('Maria Popescu')).toBeVisible();
  await page.getByRole('button', { name: 'Trimite cererea' }).click();

  await expect(page.getByRole('heading', { name: 'Mulțumim!' })).toBeVisible();
  expect(submittedRequest).toEqual({
    memberId: 12,
    certificateType: 'sunday_school_initial',
    additionalData: {
      childName: 'Maria Popescu', childGender: 'F',
      schoolName: 'Școala Gimnazială nr. 5',
      className: 'a V-a B',
    },
  });
});

test('membership, transfer, and graded school requests all use the wizard', async ({ page }) => {
  const submittedRequests: Array<Record<string, unknown>> = [];
  await setupAuthenticatedMember(page);
  await page.route('**/certificates/requests', async route => {
    submittedRequests.push(route.request().postDataJSON());
    await route.fulfill({ status: 201, json: { success: true, data: { id: 314 } } });
  });

  const scenarios = [
    {
      option: /Confirmare de membru/,
      type: 'membership',
      details: undefined,
    },
    {
      option: /Transfer la altă biserică/,
      type: 'transfer',
      details: { transferToChurch: 'Biserica Harului București' },
    },
    {
      option: /Adeverință pentru școală cu note/,
      type: 'sunday_school',
      details: {
        childName: 'Maria Popescu', childGender: 'F',
        schoolName: 'Școala Gimnazială nr. 5',
        className: 'a V-a B',
        grades: [{ date: '15 Septembrie 2026', grade: 'FB' }],
      },
    },
  ];

  for (const scenario of scenarios) {
    await page.goto('/dashboard/certificates/request');
    await expect(page.getByRole('heading', { name: 'Solicită o adeverință' })).toBeVisible();
    await page.getByRole('button', { name: scenario.option }).click();
    await page.getByRole('button', { name: /Continuă/ }).click();

    if (scenario.type === 'transfer') {
      await page.getByLabel('Biserica la care se transferă membrul').fill('Biserica Harului București');
    } else if (scenario.type === 'sunday_school') {
      await page.getByLabel('Numele copilului').fill('Maria Popescu');
      await page.getByText('Fată', { exact: true }).click();
      await page.getByLabel('Numele școlii publice').fill('Școala Gimnazială nr. 5');
      await page.getByLabel('Clasa copilului').fill('a V-a B');
      await page.getByLabel('Data notei').fill('2026-09-15');
      await page.getByLabel('Nota').fill('FB');
    }

    await page.getByRole('button', { name: /Verifică cererea/ }).click();
    await page.getByRole('button', { name: 'Trimite cererea' }).click();
    await expect(page.getByRole('heading', { name: 'Mulțumim!' })).toBeVisible();
  }

  expect(submittedRequests).toEqual(scenarios.map(scenario => ({
    memberId: 12,
    certificateType: scenario.type,
    ...(scenario.details ? { additionalData: scenario.details } : {}),
  })));
});

for (const colorScheme of ['light', 'dark'] as const) {
  for (const width of [375, 1280]) {
    test(`certificate choices show the new selection in ${colorScheme} mode at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await setupAuthenticatedMember(page);
      await page.goto('/dashboard/certificates/request');
      const options = page.getByRole('group', { name: 'Tipul adeverinței' }).getByRole('button');
      await expect(options.first()).toHaveAttribute('aria-pressed', 'true');
      await options.nth(1).click();
      await page.mouse.move(0, 0);
      await expect(options.first()).toHaveAttribute('aria-pressed', 'false');
      await expect(options.nth(1)).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => options.evaluateAll(items => items.flatMap((item, index) =>
        getComputedStyle(item, '::before').content === 'none' ? [] : [index]
      ))).toEqual([1]);
      await expect.poll(() => options.evaluateAll(items =>
        new Set(items.slice(0, 2).map(item => getComputedStyle(item).borderColor)).size
      )).toBe(2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }
}
