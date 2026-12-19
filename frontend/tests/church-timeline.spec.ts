import { expect, test, type Page } from '@playwright/test';
import type { Entry, Source } from '../src/app/dashboard/church-timeline/timeline';
import { tokenFor } from './registryFixtures';

const path = '/dashboard/church-timeline';
const memberPermission = 'view_members';
const eventPermission = 'view_events';

function entry(key: string, values: Partial<Entry>): Entry {
  return {
    key, source: 'membership', kind: 'arrival', date: null, dateIssue: null,
    memberId: null, eventId: null, participants: [], departureStatus: null,
    baptismCount: null, ordinationRole: null, ...values,
  };
}

const dated = [
  entry('arrival:21', { date: '2024-01-03', memberId: 21, participants: [{ role: 'member', name: 'Teodora Exemplu' }] }),
  entry('event:47', { source: 'event_register', date: '2024-02-11', kind: 'wedding', eventId: 47,
    participants: [{ role: 'bride', name: 'Daria Exemplu' }, { role: 'groom', name: 'Dorin Model' }] }),
  entry('status:22', { date: '2024-02-27', memberId: 21, kind: 'departure', departureStatus: 'transfer',
    participants: [{ role: 'member', name: 'Teodora Exemplu' }] }),
  entry('status:23', { date: '2024-08-01', memberId: 21, kind: 'return', participants: [{ role: 'member', name: 'Teodora Exemplu' }] }),
];
const undated = [
  entry('status:24', { kind: 'return', dateIssue: 'unverified', memberId: 22, participants: [{ role: 'member', name: 'Iulia Model' }] }),
  entry('arrival:23', { dateIssue: 'missing', memberId: 23, participants: [{ role: 'member', name: 'Felix Exemplu' }] }),
];

async function setup(page: Page, permissions: string[]) {
  const calls: string[] = [];
  const roles = ['secretary'];
  const membership = permissions.includes(memberPermission);
  const eventRegister = permissions.includes(eventPermission);
  const sources: { source: Source; firstRecordedYear: number; lastRecordedYear: number; undatedCount: number }[] = [];
  if (membership) sources.push({ source: 'membership', firstRecordedYear: 2022, lastRecordedYear: 2024, undatedCount: 2 });
  if (eventRegister) sources.push({ source: 'event_register', firstRecordedYear: 2024, lastRecordedYear: 2024, undatedCount: 0 });
  const entries = dated.filter(item => sources.some(source => source.source === item.source));
  const unknown = membership ? undated : [];

  await page.addInitScript(token => localStorage.setItem('accessToken', token), tokenFor(1, roles, permissions));
  await page.route(url => url.pathname.includes('/api/v1/'), async route => {
    const url = new URL(route.request().url());
    const endpoint = url.pathname.split('/api/v1')[1];
    calls.push(endpoint);
    const json = (data: unknown) => route.fulfill({ json: { success: true, data } });
    if (endpoint === '/auth/me') return json({ id: 1, email: 'operator@example.com', roles, permissions });
    if (endpoint === '/church-timeline/years') return json({
      years: [{ year: 2024, total: entries.length }, ...(membership ? [{ year: 2022, total: 1 }] : [])],
      sources, undatedCount: unknown.length,
    });
    if (endpoint.startsWith('/church-timeline/years/')) {
      const year = Number(endpoint.split('/').at(-1));
      const rows = year === 2024 ? entries : [];
      const coverage = sources.map(source => ({
        ...source, status: year >= source.firstRecordedYear && year <= source.lastRecordedYear ? 'unverified' : 'outside_recorded_range',
      }));
      return json({ year, entries: rows, coverage, coverageState: coverage.some(source => source.status !== 'unverified') ? 'incomplete' : 'unverified',
        totals: { total: rows.length, byKind: Object.fromEntries(rows.map(row => [row.kind, 1])) }, undatedCount: unknown.length });
    }
    if (endpoint === '/church-timeline/undated') {
      const current = Number(url.searchParams.get('page'));
      return json({ entries: unknown.slice(current - 1, current), page: current, pageSize: 1, total: unknown.length });
    }
    if (endpoint === '/events/47') return json({
      id: 47, event_type: 'wedding', event_date: '2024-02-11', wedding_bride_name: 'Daria Exemplu',
      wedding_groom_name: 'Dorin Model', created_at: '2024-02-12T10:00:00Z', updated_at: '2024-02-12T10:00:00Z',
    });
    return json([]);
  });
  return calls;
}

test('browses a year chronologically and opens the underlying records with the keyboard', async ({ page }) => {
  await setup(page, [memberPermission, eventPermission]);
  await page.goto(path);
  const list = page.getByRole('region', { name: 'Înregistrări datate' });
  await expect(list.getByRole('heading', { level: 4 })).toHaveText(['Intrare', 'Nuntă', 'Plecare', 'Revenire']);
  await expect(list.getByRole('link', { name: 'Fișa membrului' }).first()).toHaveAttribute('href', '/dashboard/members/21');
  const event = list.getByRole('button', { name: 'Detalii eveniment' });
  await event.focus();
  await page.keyboard.press('Enter');
  const details = page.getByRole('dialog', { name: 'Detalii Eveniment' });
  await expect(details.getByText('Daria Exemplu')).toBeVisible();
  await expect(details.getByRole('button', { name: 'Editează' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(event).toBeFocused();
  await page.getByLabel('Tipul înregistrării').selectOption('departure');
  await expect(list.getByRole('heading', { level: 4 })).toHaveText(['Plecare']);
  await expect(page.getByRole('complementary', { name: 'Totaluri pentru 2024' }).getByText('4', { exact: true })).toBeVisible();
  await page.getByLabel('Anul', { exact: true }).selectOption('2023');
  await expect(list.getByText('Nu există înregistrări datate în 2023.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Acoperire incompletă' })).toBeVisible();
});

test('plays and pauses on a narrow screen with reduced motion and keeps undated entries separate', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await setup(page, [memberPermission, eventPermission]);
  await page.goto(path);
  await page.getByRole('button', { name: 'Redă' }).click();
  await expect(page.getByLabel('Luna', { exact: true })).toHaveValue('1');
  const firstEntry = page.getByRole('heading', { name: 'Intrare', exact: true });
  await expect(firstEntry).toBeVisible();
  expect(await firstEntry.evaluate(node => {
    for (let parent = node.parentElement; parent; parent = parent.parentElement) {
      if (getComputedStyle(parent).animationName !== 'none') return false;
    }
    return true;
  })).toBe(true);
  await page.clock.runFor(2300);
  await expect(page.getByLabel('Luna', { exact: true })).toHaveValue('2');
  await page.getByRole('button', { name: 'Pauză' }).click();
  await page.clock.runFor(2500);
  await expect(page.getByLabel('Luna', { exact: true })).toHaveValue('2');
  await page.getByRole('button', { name: 'Luna anterioară' }).press('Enter');
  await expect(page.getByLabel('Luna', { exact: true })).toHaveValue('1');
  await page.getByRole('link', { name: 'Înregistrări fără dată (2)' }).click();
  await expect(page.getByText('Dată neverificată', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pagina următoare' }).click();
  await expect(page.getByText('Dată lipsă', { exact: true })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Totaluri pentru 2024' }).getByText('4', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

for (const permission of [memberPermission, eventPermission]) {
  test(`limits the timeline to the source authorized by ${permission}`, async ({ page }) => {
    await setup(page, [permission]);
    await page.goto(path);
    const membership = permission === memberPermission;
    const totals = page.getByRole('complementary', { name: 'Totaluri pentru 2024' });
    await expect(totals.getByText(membership ? '3' : '1', { exact: true }).first()).toBeVisible();
    await expect(page.getByText(membership ? 'Daria Exemplu' : 'Teodora Exemplu')).toHaveCount(0);
    await expect(page.getByLabel('Tipul înregistrării').getByRole('option', { name: membership ? 'Nunți' : 'Intrări' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Fișa membrului' })).toHaveCount(membership ? 3 : 0);
    await expect(page.getByRole('button', { name: 'Detalii eveniment' })).toHaveCount(membership ? 0 : 1);
  });
}

test('denies access without either source permission', async ({ page }) => {
  const calls = await setup(page, []);
  await page.goto(path);
  await expect(page.getByRole('alert').filter({ hasText: 'cronologia bisericii' })).toHaveText('Nu ai acces la cronologia bisericii.');
  expect(calls.some(endpoint => endpoint.startsWith('/church-timeline'))).toBe(false);
});
