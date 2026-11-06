import { expect, test, type Page } from '@playwright/test';

// Fixtures mirror backend/src/types/projects.ts (PublicProjectDto / PublicStageDto) exactly.
type Threshold = { amount: number; label: string | null; auto: boolean };
type StageProgress =
  | { mode: 'fixed'; raised: number; target: number; remaining: number; pct: number; reached: boolean }
  | { mode: 'open'; raised: number; next: Threshold | null; after: Threshold | null;
      reachedThresholds: Threshold[]; remainingToNext: number | null; pctToNext: number | null }
  | { mode: 'none'; raised: number };

const fixed = (raised: number, target: number): StageProgress => ({
  mode: 'fixed',
  raised,
  target,
  remaining: Math.max(0, target - raised),
  pct: Math.min(100, Math.round((raised / target) * 100)),
  reached: raised >= target,
});

const autoOpen: StageProgress = {
  mode: 'open',
  raised: 12400,
  next: { amount: 15000, label: null, auto: true },
  after: { amount: 20000, label: null, auto: true },
  reachedThresholds: [{ amount: 10000, label: null, auto: true }],
  remainingToNext: 2600,
  pctToNext: 48,
};

const definedOpen: StageProgress = {
  mode: 'open',
  raised: 23800,
  next: { amount: 30000, label: 'Acoperișul cabanei mari', auto: false },
  after: { amount: 45000, label: 'Băile și bucătăria', auto: false },
  reachedThresholds: [{ amount: 15000, label: 'Geamurile noi', auto: false }],
  remainingToNext: 6200,
  pctToNext: 59,
};

function stage(id: number, position: number, title: string, status: string, progress: StageProgress, extra: Record<string, unknown> = {}) {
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
    monthlyHistory: [],
    ...extra,
  };
}

function projectDto(
  active: StageProgress,
  opts: { visibility?: 'public' | 'members'; activeExtra?: Record<string, unknown>; contributionInfo?: string } = {},
) {
  return {
    slug: 'cladirea-noua',
    title: 'Clădirea nouă a bisericii',
    description: 'Un loc de închinare pentru generațiile care vin.',
    contributionInfo: opts.contributionInfo
      ?? 'La cutia de la intrare sau prin transfer: RO49AAAA1B31007593840000\nMențiune: Proiect clădire',
    visibility: opts.visibility ?? 'public',
    totalRaised: 612450,
    contributionCount: 180,
    stages: [
      stage(11, 1, 'Fundația', 'completed', fixed(120000, 120000)),
      stage(12, 2, 'Structura', 'completed', fixed(310000, 310000)),
      stage(13, 3, 'Acoperișul', 'completed', fixed(144000, 144000)),
      stage(14, 4, 'Grupurile sanitare', 'active', active, { contributionCount: 42, ...opts.activeExtra }),
      stage(15, 5, 'Finisajele', 'planned', fixed(0, 80000)),
      stage(16, 6, 'Mobilierul', 'planned', { mode: 'none', raised: 0 }),
    ],
    currentStageId: 14,
    updatedAt: '2026-10-12T09:30:00.000Z',
  };
}

type Reply = { status: number; json: unknown };
const ok = (data: unknown): Reply => ({ status: 200, json: { success: true, data } });

/** Routes the public project call to whatever `reply.current` holds at the time of the request. */
async function mockProject(page: Page, first: Reply) {
  const reply = { current: first, count: 0 };
  await page.route('**/public/projects/cladirea-noua', async route => {
    reply.count += 1;
    await route.fulfill(reply.current);
  });
  return reply;
}

/** Collects console errors and uncaught exceptions (failed mocked requests are expected noise). */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', msg => {
    if (msg.type() === 'error' && !/Failed to load resource/.test(msg.text())) errors.push(msg.text());
  });
  page.on('pageerror', err => errors.push(err.message));
  return errors;
}

const PATH = '/proiecte/cladirea-noua/prezentare';
const qr = (page: Page) => page.getByLabel('Cod QR spre pagina proiectului');

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.clock.install();
});

test('shows the current stage, steps through stages with the arrows and survives a failed refresh', async ({ page }) => {
  const errors = watchErrors(page);
  const reply = await mockProject(page, ok(projectDto(fixed(38450, 60000))));

  await page.goto(PATH);
  const main = page.getByRole('main');
  await expect(page.getByRole('heading', { name: 'Grupurile sanitare' })).toBeVisible();
  await expect(main).toContainText('38.450 lei');
  await expect(main).toContainText('ETAPA 4 DIN 6');
  await expect(qr(page)).toBeVisible();
  expect(await qr(page).evaluate(el => el.tagName)).toBe('CANVAS');
  await expect(main).toContainText('42 de contribuții');
  await expect(main.locator('footer')).toContainText('Transfer: RO49AAAA1B31007593840000');
  await page.mouse.move(200, 200);
  await expect(page.getByRole('button', { name: 'Ecran complet' })).toBeVisible();

  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { name: 'Finisajele' })).toBeVisible();
  await expect(page).toHaveURL(/etapa=15/);
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('heading', { name: 'Grupurile sanitare' })).toBeVisible();
  await expect(page).toHaveURL(/etapa=14/);

  reply.current = ok(projectDto(fixed(38950, 60000)));
  await page.clock.runFor(60000);
  await expect(main).toContainText('38.950 lei');
  await expect(page.locator('.transition-\\[width\\].duration-700')).toHaveCount(1);

  const before = reply.count;
  reply.current = { status: 500, json: { success: false, message: 'Eroare de server' } };
  await page.clock.runFor(60000);
  await expect.poll(() => reply.count).toBeGreaterThan(before);
  await expect(main).toContainText('38.950 lei');
  await expect(page.getByText(/Nu am putut|eroare/i)).toHaveCount(0);

  expect(errors).toEqual([]);
});

test('a stage given in ?etapa= is shown instead of the current one', async ({ page }) => {
  await mockProject(page, ok(projectDto(fixed(38450, 60000))));
  await page.goto(`${PATH}?etapa=12`);
  await expect(page.getByRole('heading', { name: 'Structura' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('ETAPA 2 DIN 6');
});

test('a members-only project has no QR code', async ({ page }) => {
  await mockProject(page, ok(projectDto(fixed(38450, 60000), { visibility: 'members' })));
  await page.goto(PATH);
  await expect(page.getByRole('heading', { name: 'Grupurile sanitare' })).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect(qr(page)).toHaveCount(0);
});

test('a bricks stage counts bricks and an automatic open stage shows the next threshold', async ({ page }) => {
  const reply = await mockProject(page, ok(projectDto(fixed(24000, 60000), { activeExtra: { displayStyle: 'bricks', brickValue: 1000 } })));
  await page.goto(PATH);
  await expect(page.getByRole('main')).toContainText('din 60 cărămizi puse');

  reply.current = ok(projectDto(autoOpen));
  await page.reload();
  await expect(page.getByRole('main')).toContainText('Următorul obiectiv: 15.000 lei');
});

test('the footer shows the whole IBAN as written, even inside one long paragraph', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const contributionInfo = 'Darurile se pot aduce la cutia de la intrare, la casierie după fiecare serviciu de duminică '
    + 'sau prin transfer bancar în contul bisericii RO49 AAAA 1B31 0075 9384 0000, cu mențiunea Proiect clădire.';
  await mockProject(page, ok(projectDto(fixed(38450, 60000), { contributionInfo })));
  await page.goto(PATH);
  const howToGive = page.getByRole('main').locator('footer p').nth(1);
  await expect(howToGive).toHaveText('Transfer: RO49 AAAA 1B31 0075 9384 0000');
  const clipped = await howToGive.evaluate(el => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight);
  expect(clipped).toBe(false);
});

test('without an IBAN the footer keeps the first line on at most two lines', async ({ page }) => {
  await mockProject(page, ok(projectDto(fixed(38450, 60000), { contributionInfo: 'La cutia de la intrare.\nMulțumim.' })));
  await page.goto(PATH);
  const howToGive = page.getByRole('main').locator('footer p').nth(1);
  await expect(howToGive).toHaveText('La cutia de la intrare.');
  await expect(howToGive).toHaveClass(/line-clamp-2/);
});

test('a wall that would need more than 120 bricks is drawn with 120', async ({ page }) => {
  await mockProject(page, ok(projectDto(fixed(5000, 1000000), { activeExtra: { displayStyle: 'bricks', brickValue: 1000 } })));
  await page.goto(PATH);
  await expect(page.getByRole('main')).toContainText('din 120 cărămizi puse');
  const bricks = await page.getByRole('img', { name: /cărămizi puse/ }).locator('.grid > div').count();
  expect(bricks).toBeLessThanOrEqual(132); // 120 bricks plus the half bricks at the ends of odd rows
});

test('a fixed stage over its target thanks everyone', async ({ page }) => {
  await mockProject(page, ok(projectDto(fixed(62000, 60000))));
  await page.goto(PATH);
  await expect(page.getByRole('main')).toContainText('Am atins obiectivul. Mulțumim tuturor.');
  await expect(page.getByText(/Mai avem nevoie/)).toHaveCount(0);
});

test('a project that is not found asks to sign in on this computer', async ({ page }) => {
  await mockProject(page, { status: 404, json: { success: false, message: 'Proiectul nu a fost găsit' } });
  await page.goto(PATH);
  await expect(page.getByText(
    'Proiectul nu a fost găsit sau este disponibil doar membrilor. Autentifică-te pe acest calculator pentru a-l prezenta.',
  )).toBeVisible();
  const login = page.getByRole('link', { name: /Autentificare/ });
  await expect(login).toHaveAttribute('href', `/login?redirectUrl=${encodeURIComponent(PATH)}`);
});

for (const viewport of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
  test(`every view fits a ${viewport.width}×${viewport.height} screen without scrolling`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const variants: Record<string, StageProgress | [StageProgress, Record<string, unknown>]> = {
      A: fixed(38450, 60000),
      C: [fixed(24000, 60000), { displayStyle: 'bricks', brickValue: 1000 }],
      C120: [fixed(5000, 1000000), { displayStyle: 'bricks', brickValue: 1000 }],
      D: definedOpen,
      E: autoOpen,
    };
    const reply = await mockProject(page, ok(projectDto(fixed(0, 1))));
    for (const [name, v] of Object.entries(variants)) {
      const [progress, activeExtra] = Array.isArray(v) ? v : [v, {}];
      reply.current = ok(projectDto(progress, { activeExtra }));
      await page.goto(PATH);
      await expect(page.getByRole('heading', { name: 'Grupurile sanitare' })).toBeVisible();
      const fit = await page.evaluate(() => {
        const main = document.querySelector('main')!;
        const inner = Array.from(main.querySelectorAll('*')).reduce((max, el) => Math.max(max, el.getBoundingClientRect().bottom), 0);
        return { doc: document.documentElement.scrollHeight, width: document.documentElement.scrollWidth, inner, main: main.getBoundingClientRect().bottom };
      });
      expect(fit.doc, `${name} page height`).toBeLessThanOrEqual(viewport.height);
      expect(fit.width, `${name} page width`).toBeLessThanOrEqual(viewport.width);
      expect(fit.inner, `${name} content bottom`).toBeLessThanOrEqual(fit.main + 0.5);
      const shots = process.env.PRESENTATION_SHOTS;
      if (shots) await page.screenshot({ path: `${shots}/${name}-${viewport.width}x${viewport.height}.png` });
    }
  });
}
