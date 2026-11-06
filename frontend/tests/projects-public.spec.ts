import { expect, test, type Page } from '@playwright/test';

// Fixtures mirror backend/src/types/projects.ts (PublicProjectDto / PublicStageDto) exactly.
type StageProgress =
  | { mode: 'fixed'; raised: number; target: number; remaining: number; pct: number; reached: boolean }
  | { mode: 'open'; raised: number; next: Threshold | null; after: Threshold | null;
      reachedThresholds: Threshold[]; remainingToNext: number | null; pctToNext: number | null }
  | { mode: 'none'; raised: number };
type Threshold = { amount: number; label: string | null; auto: boolean };

function stage(
  id: number,
  position: number,
  title: string,
  status: 'planned' | 'active' | 'completed',
  progress: StageProgress,
  extra: Record<string, unknown> = {},
) {
  return {
    id,
    position,
    title,
    description: null,
    status,
    targetMode: progress.mode,
    displayStyle: 'bar',
    brickValue: null,
    completedAt: status === 'completed' ? '2026-06-20' : null,
    progress,
    contributionCount: 0,
    lastContributionOn: null,
    monthlyHistory: [] as { month: string; cumulative: number }[],
    ...extra,
  };
}

const fixed = (raised: number, target: number) => ({
  mode: 'fixed' as const,
  raised,
  target,
  remaining: Math.max(0, target - raised),
  pct: Math.min(100, Math.round((raised / target) * 100)),
  reached: raised >= target,
});

function projectDto(active: StageProgress) {
  return {
    slug: 'cladirea-noua',
    title: 'Clădirea nouă a bisericii',
    description: 'Un loc de închinare pentru generațiile care vin.',
    contributionInfo: 'La cutia de la intrare.\nPrin transfer bancar: RO49AAAA1B31007593840000\nMențiune: Proiect clădire',
    visibility: 'public',
    totalRaised: 612450,
    contributionCount: 180,
    stages: [
      stage(11, 1, 'Fundația', 'completed', fixed(120000, 120000)),
      stage(12, 2, 'Structura', 'completed', fixed(310000, 310000)),
      stage(13, 3, 'Acoperișul', 'completed', fixed(144000, 144000)),
      stage(14, 4, 'Grupurile sanitare', 'active', active, {
        description: 'Toalete și o cameră pentru mame cu copii mici.',
        contributionCount: 42,
        lastContributionOn: '2026-10-12',
        monthlyHistory: [
          { month: '2026-06', cumulative: 6200 },
          { month: '2026-07', cumulative: 14800 },
          { month: '2026-08', cumulative: 22100 },
          { month: '2026-09', cumulative: 31900 },
          { month: '2026-10', cumulative: 38450 },
        ],
      }),
      stage(15, 5, 'Finisajele', 'planned', {
        mode: 'open',
        raised: 0,
        next: { amount: 1000, label: null, auto: true },
        after: { amount: 1500, label: null, auto: true },
        reachedThresholds: [],
        remainingToNext: 1000,
        pctToNext: 0,
      }),
    ],
    currentStageId: 14,
    updatedAt: '2026-10-12T09:30:00.000Z',
  };
}

async function mockProject(page: Page, body: unknown, status = 200) {
  await page.route('**/public/projects/cladirea-noua', async route => {
    await route.fulfill({ status, json: body });
  });
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
});

test('the public project page shows the active stage, all stages and the stage page', async ({ page }) => {
  await mockProject(page, { success: true, data: projectDto(fixed(38450, 60000)) });

  await page.goto('/proiecte/cladirea-noua');
  await expect(page.getByRole('heading', { name: 'Clădirea nouă a bisericii' })).toBeVisible();
  await expect(page.getByText('38.450 lei', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Mai avem nevoie de 21.550 lei')).toBeVisible();
  await expect(page.getByRole('img', { name: /64 la sută/ })).toBeVisible();

  const items = page.getByRole('list', { name: 'Toate etapele' }).getByRole('listitem');
  await expect(items).toHaveCount(5);
  for (const i of [0, 1, 2]) await expect(items.nth(i)).toContainText('Finalizată');
  await expect(items.nth(3)).toContainText('În derulare');
  await expect(items.nth(4)).toContainText('Urmează');

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await page.getByRole('link', { name: /Vezi etapa/ }).click();
  await expect(page).toHaveURL(/\/proiecte\/cladirea-noua\/etape\/14$/);
  await expect(page.getByRole('heading', { name: 'Grupurile sanitare' })).toBeVisible();
  for (const month of ['Iun', 'Iul', 'Aug', 'Sep', 'Oct']) {
    await expect(page.getByText(month, { exact: true })).toBeVisible();
  }
  await expect(page.getByText(/Contribuțiile tale/)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('an unknown or members-only project shows the not-found message', async ({ page }) => {
  await mockProject(page, { success: false, message: 'Proiectul nu a fost găsit' }, 404);

  await page.goto('/proiecte/cladirea-noua');
  await expect(page.getByText('Proiectul nu a fost găsit sau este disponibil doar membrilor.')).toBeVisible();
  await expect(page.getByRole('link', { name: /Autentificare/ })).toBeVisible();
});

test('a fixed stage that reached its target thanks everyone instead of asking for more', async ({ page }) => {
  await mockProject(page, { success: true, data: projectDto(fixed(62000, 60000)) });

  await page.goto('/proiecte/cladirea-noua');
  await expect(page.getByText('Am atins obiectivul. Mulțumim tuturor.')).toBeVisible();
  await expect(page.getByText(/Mai avem nevoie/)).toHaveCount(0);
});

test('a token the server rejects and cannot renew falls back to the public project without leaving the page', async ({ page }) => {
  // Well-formed JWT that is still valid client-side (exp in 2099) but rejected by the API, e.g. revoked.
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ userId: 1, email: 'a@b.ro', roles: [], permissions: [], exp: 4102444800 })}.sig`;
  await page.addInitScript(t => localStorage.setItem('accessToken', t), token);
  await page.route('**/member-projects/cladirea-noua', async route => {
    await route.fulfill({ status: 401, json: { success: false, message: 'Token expirat' } });
  });
  await mockProject(page, { success: true, data: projectDto(fixed(38450, 60000)) });

  await page.goto('/proiecte/cladirea-noua');
  await expect(page.getByText('38.450 lei', { exact: true }).first()).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/proiecte\/cladirea-noua$/);
  // Without a refresh token the session cannot be renewed: the tokens are cleared, like a logout.
  expect(await page.evaluate(() => localStorage.getItem('accessToken'))).toBeNull();
});

test('too many requests on the public route shows a distinct message', async ({ page }) => {
  await mockProject(page, { success: false, message: 'Prea multe cereri' }, 429);
  await page.goto('/proiecte/cladirea-noua');
  await expect(page.getByText('Sunt multe cereri acum. Încearcă din nou peste un minut.')).toBeVisible();
  await expect(page.getByText(/Verifică conexiunea/)).toHaveCount(0);
});

test('a spaced IBAN gets a copy button that copies it without spaces', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __copied: string[] }).__copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => { (window as unknown as { __copied: string[] }).__copied.push(text); } },
    });
  });
  const dto = projectDto(fixed(38450, 60000));
  dto.contributionInfo = 'Prin transfer bancar: RO49 AAAA 1B31 0075 9384 0000\nMențiune: Proiect clădire';
  await mockProject(page, { success: true, data: dto });

  await page.goto('/proiecte/cladirea-noua');
  await page.getByRole('button', { name: 'Copiază IBAN-ul' }).click();
  await expect(page.getByRole('button', { name: 'IBAN copiat' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __copied: string[] }).__copied)).toEqual(['RO49AAAA1B31007593840000']);
});

// --- Member view (Task 11) ---
const memberToken = (roles: string[] = []) => {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ userId: 7, email: 'membru@b.ro', roles, permissions: [], exp: 4102444800 })}.sig`;
};

async function mockMemberProject(page: Page, items: { contributedOn: string; amount: number; stageId: number | null }[]) {
  await page.addInitScript(t => localStorage.setItem('accessToken', t), memberToken());
  const total = items.reduce((s, i) => s + i.amount, 0);
  await page.route('**/member-projects/cladirea-noua', async route => {
    await route.fulfill({ json: { success: true, data: { ...projectDto(fixed(38450, 60000)), myContributions: { total, items } } } });
  });
}

test('a signed-in member sees their own contributions for the stage', async ({ page }) => {
  await mockMemberProject(page, [
    { contributedOn: '2026-09-01', amount: 500, stageId: 14 },
    { contributedOn: '2026-10-01', amount: 200, stageId: 14 },
    { contributedOn: '2026-06-01', amount: 900, stageId: 11 },
  ]);
  await page.goto('/proiecte/cladirea-noua/etape/14');
  await expect(page.getByText('Contribuțiile tale: 700 lei')).toBeVisible();
  await expect(page.getByText('Doar tu vezi această sumă, când ești conectat.')).toBeVisible();
});

test('a member with no contributions sees no personal card', async ({ page }) => {
  await mockMemberProject(page, []);
  await page.goto('/proiecte/cladirea-noua/etape/14');
  await expect(page.getByRole('heading', { name: 'Grupurile sanitare' })).toBeVisible();
  await expect(page.getByText(/Contribuțiile tale/)).toHaveCount(0);
});

test('a members-only project without a token offers the login link', async ({ page }) => {
  await mockProject(page, { success: false, message: 'Proiectul nu a fost găsit' }, 404);
  await page.goto('/proiecte/cladirea-noua');
  await expect(page.getByText('Proiectul nu a fost găsit sau este disponibil doar membrilor.')).toBeVisible();
  await expect(page.getByRole('link', { name: /Autentificare/ }))
    .toHaveAttribute('href', '/login?redirectUrl=%2Fproiecte%2Fcladirea-noua');
});

test('the member dashboard lists the visible projects', async ({ page }) => {
  await page.addInitScript(t => localStorage.setItem('accessToken', t), memberToken());
  await page.route('**/member-projects', async route => {
    await route.fulfill({ json: { success: true, data: [{
      id: 1, title: 'Clădirea nouă a bisericii', slug: 'cladirea-noua', visibility: 'members', status: 'active',
      totalRaised: 612450, currentStage: { title: 'Grupurile sanitare', progress: fixed(38450, 60000) },
    }] } });
  });
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Proiectele bisericii' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Clădirea nouă a bisericii/ })).toHaveAttribute('href', '/proiecte/cladirea-noua');
});

test('the member dashboard has no projects card when nothing is visible', async ({ page }) => {
  await page.addInitScript(t => localStorage.setItem('accessToken', t), memberToken());
  await page.route('**/member-projects', async route => route.fulfill({ json: { success: true, data: [] } }));
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Profilul Meu' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Proiectele bisericii' })).toHaveCount(0);
});

// --- Expired access token on the public pages ---
const sessionToken = (email: string) => {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ userId: 7, email, roles: [], permissions: [], exp: 4102444800 })}.sig`;
};

async function expiredSession(page: Page, refreshOk: boolean) {
  const oldToken = sessionToken('vechi@b.ro');
  const newToken = sessionToken('nou@b.ro');
  await page.addInitScript(([t, r]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('accessToken', t);
    localStorage.setItem('refreshToken', r);
  }, [oldToken, 'refresh-1']);
  await page.route('**/auth/refresh', async route => {
    await route.fulfill(refreshOk
      ? { json: { success: true, data: { accessToken: newToken, refreshToken: 'refresh-2' } } }
      : { status: 401, json: { success: false, message: 'Sesiune expirată' } });
  });
  await page.route('**/member-projects/cladirea-noua', async route => {
    if (route.request().headers().authorization !== `Bearer ${newToken}`) {
      await route.fulfill({ status: 401, json: { success: false, message: 'Token expirat' } });
      return;
    }
    await route.fulfill({ json: { success: true, data: {
      ...projectDto(fixed(38450, 60000)),
      visibility: 'members',
      myContributions: { total: 500, items: [{ contributedOn: '2026-09-01', amount: 500, stageId: 14 }] },
    } } });
  });
  return { newToken };
}

test('an expired access token is renewed and the member data is shown', async ({ page }) => {
  const { newToken } = await expiredSession(page, true);
  await mockProject(page, { success: false, message: 'Proiectul nu a fost găsit' }, 404);

  await page.goto('/proiecte/cladirea-noua/etape/14');
  await expect(page.getByText('Contribuțiile tale: 500 lei')).toBeVisible();
  await expect(page).toHaveURL(/\/proiecte\/cladirea-noua\/etape\/14$/);
  expect(await page.evaluate(() => localStorage.getItem('accessToken'))).toBe(newToken);
});

test('a session that cannot be renewed shows the public data', async ({ page }) => {
  await expiredSession(page, false);
  await mockProject(page, { success: true, data: projectDto(fixed(38450, 60000)) });

  await page.goto('/proiecte/cladirea-noua/etape/14');
  await expect(page.getByRole('heading', { name: 'Grupurile sanitare' })).toBeVisible();
  await expect(page.getByText(/Contribuțiile tale/)).toHaveCount(0);
  await expect(page).toHaveURL(/\/proiecte\/cladirea-noua\/etape\/14$/);
  expect(await page.evaluate(() => localStorage.getItem('refreshToken'))).toBeNull();
});

test('a members-only project with a session that cannot be renewed offers the login link', async ({ page }) => {
  await expiredSession(page, false);
  await mockProject(page, { success: false, message: 'Proiectul nu a fost găsit' }, 404);

  await page.goto('/proiecte/cladirea-noua');
  await expect(page.getByText('Proiectul nu a fost găsit sau este disponibil doar membrilor.')).toBeVisible();
  await expect(page.getByRole('link', { name: /Autentificare/ }))
    .toHaveAttribute('href', '/login?redirectUrl=%2Fproiecte%2Fcladirea-noua');
});

// --- One shared refresh (AuthContext and the member read both see an EXPIRED access token) ---
const expiredToken = (email: string) => {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ userId: 7, email, roles: [], permissions: [], exp: 1700000000 })}.sig`;
};

type RefreshReply = 'ok' | 'server-error' | 'network-error' | 'rejected';

async function expiredJwtSession(page: Page, reply: RefreshReply) {
  const oldToken = expiredToken('vechi@b.ro');
  const newToken = sessionToken('nou@b.ro');
  await page.addInitScript(([t, r]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('accessToken', t);
    localStorage.setItem('refreshToken', r);
  }, [oldToken, 'refresh-1']);
  const refreshes: string[] = [];
  await page.route('**/auth/refresh', async route => {
    refreshes.push(route.request().postDataJSON()?.refreshToken);
    if (reply === 'ok') {
      await route.fulfill({ json: { success: true, data: { accessToken: newToken, refreshToken: 'refresh-2' } } });
    } else if (reply === 'server-error') {
      await route.fulfill({ status: 500, json: { success: false, message: 'Eroare de server' } });
    } else if (reply === 'network-error') {
      await route.abort('internetdisconnected');
    } else {
      await route.fulfill({ status: 401, json: { success: false, message: 'Token de refresh invalid sau expirat' } });
    }
  });
  await page.route('**/member-projects/cladirea-noua', async route => {
    if (route.request().headers().authorization !== `Bearer ${newToken}`) {
      await route.fulfill({ status: 401, json: { success: false, message: 'Token expirat' } });
      return;
    }
    await route.fulfill({ json: { success: true, data: {
      ...projectDto(fixed(38450, 60000)),
      visibility: 'members',
      myContributions: { total: 500, items: [{ contributedOn: '2026-09-01', amount: 500, stageId: 14 }] },
    } } });
  });
  return { oldToken, newToken, refreshes };
}

test('an expired token is renewed with exactly one refresh shared by the whole app', async ({ page }) => {
  const { newToken, refreshes } = await expiredJwtSession(page, 'ok');
  await mockProject(page, { success: false, message: 'Proiectul nu a fost găsit' }, 404);

  await page.goto('/proiecte/cladirea-noua/etape/14');
  await expect(page.getByText('Contribuțiile tale: 500 lei')).toBeVisible();
  await page.waitForTimeout(500);
  expect(refreshes).toEqual(['refresh-1']);
  expect(await page.evaluate(() => localStorage.getItem('accessToken'))).toBe(newToken);
  expect(await page.evaluate(() => localStorage.getItem('refreshToken'))).toBe('refresh-2');
});

for (const reply of ['server-error', 'network-error'] as const) {
  test(`a refresh that fails with a ${reply} keeps the session and shows the public project`, async ({ page }) => {
    const { oldToken } = await expiredJwtSession(page, reply);
    await mockProject(page, { success: true, data: projectDto(fixed(38450, 60000)) });

    await page.goto('/proiecte/cladirea-noua/etape/14');
    await expect(page.getByRole('heading', { name: 'Grupurile sanitare' })).toBeVisible();
    await expect(page.getByText(/Contribuțiile tale/)).toHaveCount(0);
    await page.waitForTimeout(500);
    await expect(page).toHaveURL(/\/proiecte\/cladirea-noua\/etape\/14$/);
    expect(await page.evaluate(() => localStorage.getItem('accessToken'))).toBe(oldToken);
    expect(await page.evaluate(() => localStorage.getItem('refreshToken'))).toBe('refresh-1');
  });
}

test('a refresh the server rejects ends the session and a members-only project offers the login link', async ({ page }) => {
  const { refreshes } = await expiredJwtSession(page, 'rejected');
  await mockProject(page, { success: false, message: 'Proiectul nu a fost găsit' }, 404);

  await page.goto('/proiecte/cladirea-noua');
  await expect(page.getByText('Proiectul nu a fost găsit sau este disponibil doar membrilor.')).toBeVisible();
  await expect(page.getByRole('link', { name: /Autentificare/ }))
    .toHaveAttribute('href', '/login?redirectUrl=%2Fproiecte%2Fcladirea-noua');
  await page.waitForTimeout(500);
  expect(refreshes).toEqual(['refresh-1']);
  expect(await page.evaluate(() => localStorage.getItem('accessToken'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('refreshToken'))).toBeNull();
});
