import { expect, test, type Page } from '@playwright/test';

// Mirrors backend PublicProjectDto / PublicContributionDto (backend/src/types/projects.ts).
const minimalStage = (id: number, position: number, title: string) => ({
  id, position, title, description: null, status: 'active', targetMode: 'none', displayStyle: 'bar', brickValue: null,
  completedAt: null, progress: { mode: 'none', raised: 0 }, contributionCount: 0, lastContributionOn: null, monthlyHistory: [],
});

const project = (stages: unknown[] = []) => ({
  slug: 'cladirea-noua', title: 'Clădirea nouă a bisericii', description: null, contributionInfo: null,
  visibility: 'public', totalRaised: 12450, contributionCount: 3, stages, currentStageId: null,
  updatedAt: '2026-10-12T09:30:00.000Z',
});

const item = (n: number, over: Record<string, unknown> = {}) => ({
  contributedOn: `2026-09-${String(28 - (n % 28)).padStart(2, '0')}`, kind: 'individual', method: null, envelopeCount: null,
  amount: 100 + n, stageId: null, ...over,
});

async function mock(page: Page, stages: unknown[], pages: (q: URLSearchParams) => { items: unknown[]; total: number }) {
  await page.route(url => url.pathname.endsWith('/public/projects/cladirea-noua'), route =>
    route.fulfill({ json: { success: true, data: project(stages) } }));
  await page.route(url => url.pathname.endsWith('/public/projects/cladirea-noua/contributions'), route =>
    route.fulfill({ json: { success: true, data: pages(new URL(route.request().url()).searchParams) } }));
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
});

test('the project page links to a read-only, name-free contributions list', async ({ page }) => {
  await mock(page, [], () => ({ total: 2, items: [
    item(0, { contributedOn: '2026-09-28', amount: 150, method: 'cash' }),
    item(1, { contributedOn: '2026-09-21', kind: 'aggregate', envelopeCount: 12, amount: 2300 }),
  ] }));

  await page.goto('/proiecte/cladirea-noua');
  await page.getByRole('link', { name: /Vezi toate contribuțiile/ }).click();
  await expect(page).toHaveURL(/\/proiecte\/cladirea-noua\/contributii$/);
  await expect(page.getByRole('heading', { name: 'Contribuții', exact: true })).toBeVisible();
  await expect(page.getByText(/nu afișăm numele lor/)).toBeVisible();

  const rows = page.getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('28 septembrie 2026');
  await expect(rows.nth(0)).toContainText('Numerar');
  await expect(rows.nth(0)).toContainText('Proiectul în general');
  await expect(rows.nth(0)).toContainText('150 lei');
  await expect(rows.nth(1)).toContainText('Colectă · 12 plicuri');
  await expect(page.getByRole('button', { name: /Editează|Adaugă/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Arată mai multe' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await page.getByRole('link', { name: /Înapoi la proiect/ }).click();
  await expect(page).toHaveURL(/\/proiecte\/cladirea-noua$/);
});

test('"Arată mai multe" appends the next page and the stage filter narrows the list', async ({ page }) => {
  const stages = [minimalStage(14, 1, 'Fundația'), minimalStage(15, 2, 'Acoperișul')];
  await mock(page, stages, q => {
    if (q.get('stageId') === '15') return { total: 1, items: [item(0, { stageId: 15, amount: 777 })] };
    const p = Number(q.get('page'));
    return { total: 25, items: Array.from({ length: p === 1 ? 20 : 5 }, (_, i) => item(i + (p - 1) * 20, { stageId: 14 })) };
  });

  await page.goto('/proiecte/cladirea-noua/contributii');
  const rows = page.getByRole('listitem');
  await expect(rows).toHaveCount(20);
  await page.getByRole('button', { name: 'Arată mai multe' }).click();
  await expect(rows).toHaveCount(25);
  await expect(page.getByRole('button', { name: 'Arată mai multe' })).toHaveCount(0);

  await page.getByLabel('Arată contribuțiile pentru').selectOption({ label: 'Acoperișul' });
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('777 lei');
  await expect(rows.first()).toContainText('Acoperișul');
});
