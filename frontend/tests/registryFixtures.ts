import type { Page, Route } from '@playwright/test';

// Shared fixtures for the registry page specs (registry*.spec.ts): an in-memory registry behind page.route.

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
export const tokenFor = (userId: number, roles: string[], permissions: string[]) =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ userId, email: 'a@b.ro', roles, permissions, exp: 4102444800 })}.sig`;

export const SECRETARY = {
  userId: 3, roles: ['secretary'],
  permissions: [
    'view_document_registry', 'take_registry_numbers', 'manage_document_registry', 'cancel_registry_numbers',
    // The pages the automatic rows link to (see menuConfig)
    'issue_certificates', 'view_registrations', 'view_baptism_requests',
  ],
};
export const PASTOR = { userId: 5, roles: ['pastor'], permissions: ['view_document_registry', 'take_registry_numbers'] };
/** The senior pastor also holds the Pastor role; senior_pastor adds only the right to cancel numbers. */
export const SENIOR_PASTOR = {
  userId: 6, roles: ['pastor', 'senior_pastor'],
  permissions: ['view_document_registry', 'take_registry_numbers', 'cancel_registry_numbers'],
};

export type Entry = Record<string, unknown> & { id: number; year: number; number: number; cancelledAt: string | null };
export type Year = Record<string, unknown> & { year: number; nextNumber: number; usedCount: number; cancelledCount: number; closedAt: string | null };

export function entry(id: number, number: number, registeredOn: string, overrides: Partial<Entry> = {}): Entry {
  return {
    id, year: Number(registeredOn.slice(0, 4)), number, registeredOn, direction: 'out', category: 'manual',
    subject: 'Adresă', counterparty: null, sourceType: null, sourceId: null, sourceExists: false, sourceRejected: false,
    linkedEntryId: null, linkedNumber: null, resolvedByNumber: null, isLegacyImport: false,
    createdBy: 3, createdByName: 'Maria Secretar', cancelledAt: null, cancelledByName: null, cancelReason: null,
    ...overrides,
  };
}

export function year(y: number, overrides: Partial<Year> = {}): Year {
  return {
    year: y, nextNumber: 1, startNumber: 1, startConfirmed: true, closedAt: null, closedByName: null,
    closingNote: null, usedCount: 0, cancelledCount: 0, isCurrent: false, ...overrides,
  };
}

/** Realistic registry used by the evidence screenshots: automatic, request, manual, cancelled and imported rows. */
export function realisticRegistry(): { years: Year[]; entries: Entry[] } {
  const auto = { category: 'certificate', sourceType: 'certificate', sourceExists: true, createdBy: 3, createdByName: 'Maria Secretar' };
  const request = { direction: 'in', category: 'certificate_request', sourceType: 'certificate_request', sourceExists: true };
  return {
    years: [
      year(2026, { nextNumber: 148, startNumber: 140, usedCount: 11, cancelledCount: 1, isCurrent: true }),
      year(2025, { nextNumber: 313, usedCount: 312, closedAt: '2025-12-31T18:00:00Z', closedByName: 'Ion Exemplu',
        closingNote: 'Registrul conține 312 numere, de la 1 la 312, dintre care 4 anulate. Închis la 31.12.2025 de Ion Exemplu.' }),
      year(2024, { nextNumber: 290, usedCount: 289 }),
    ],
    entries: [
      entry(47, 147, '2026-10-22', { ...auto, subject: 'Adeverință de membru · Ana Popescu', counterparty: 'pentru bancă', linkedEntryId: 46, linkedNumber: 146, sourceId: 31 }),
      entry(46, 146, '2026-10-22', { ...request, subject: 'Cerere adeverință · Ana Popescu', counterparty: 'primită pe site', resolvedByNumber: 147, sourceId: 30 }),
      entry(45, 145, '2026-10-20', { subject: 'Adresă privind autorizația pentru tabără', counterparty: 'Primăria Sibiu', createdBy: 5, createdByName: 'Pastor Ionescu' }),
      entry(44, 144, '2026-10-18', { ...auto, subject: 'Adeverință de membru · Ion Marin', cancelledAt: '2026-10-18T12:00:00Z',
        cancelledByName: 'Maria Secretar', cancelReason: 'număr dat greșit, emis din nou ca 143', sourceId: 29, sourceExists: false }),
      entry(43, 143, '2026-10-18', { ...auto, subject: 'Adeverință de membru · Ion Marin', counterparty: 'pentru școală', sourceId: 28 }),
      entry(42, 142, '2026-10-15', { direction: 'in', category: 'registration_request', sourceType: 'registration_request', sourceId: 12, sourceExists: false,
        subject: 'Cerere de înscriere · Maria Stan', counterparty: 'primită pe site' }),
      entry(41, 140, '2026-10-02', { subject: 'Convocare adunare generală', counterparty: 'Membrii bisericii' }),
      // Only certificates are imported from before the registry
      entry(40, 138, '2026-09-30', { ...auto, subject: 'Adeverință · Elena Dobre', counterparty: 'Comunitatea Muntenia',
        sourceId: 20, isLegacyImport: true, createdBy: null, createdByName: null }),
      entry(30, 312, '2025-12-30', { subject: 'Adeverință de transfer · Dan Vasile', counterparty: 'către Biserica Speranța' }),
      entry(29, 311, '2025-12-28', { direction: 'in', subject: 'Adresă de la Comunitatea regională', counterparty: 'raport anual' }),
    ],
  };
}

export type Calls = { method: string; path: string; body: unknown; search: string }[];

/** Signs in as `who` and serves the registry from memory; returns the calls the page made. */
export async function setupRegistry(
  page: Page,
  who: { userId: number; roles: string[]; permissions: string[] },
  data: { years: Year[]; entries: Entry[] } = realisticRegistry(),
): Promise<Calls> {
  const calls: Calls = [];
  const { years, entries } = data;
  await page.addInitScript(t => localStorage.setItem('accessToken', t), tokenFor(who.userId, who.roles, who.permissions));
  await page.route(
    url => url.pathname.includes('/api/v1/'),
    async (route: Route) => {
      const req = route.request();
      const url = new URL(req.url());
      const path = url.pathname.replace(/^.*\/api\/v1/, '');
      const json = (d: unknown, status = 200) => route.fulfill({ status, json: { success: true, data: d } });
      const fail = (message: string, status = 400) => route.fulfill({ status, json: { success: false, message } });
      const body = req.method() === 'GET' ? null : req.postDataJSON();
      if (path.startsWith('/registry')) calls.push({ method: req.method(), path, body, search: url.search });

      if (req.method() === 'GET' && path === '/registry/years') return json(years);
      if (req.method() === 'GET' && path === '/registry') {
        const p = url.searchParams;
        const y = Number(p.get('year') ?? years.find(x => x.isCurrent)?.year);
        const q = (p.get('q') ?? '').toLowerCase();
        return json(entries
          .filter(e => e.year === y)
          .filter(e => !p.get('direction') || e.direction === p.get('direction'))
          .filter(e => p.get('cancelled') !== 'true' || e.cancelledAt)
          .filter(e => !q || `${e.number} ${e.subject} ${e.counterparty ?? ''}`.toLowerCase().includes(q))
          .sort((a, b) => b.number - a.number));
      }
      if (req.method() === 'POST' && path === '/registry') {
        if (!String(body.subject ?? '').trim()) return fail('Scrie pentru ce e numărul.');
        const current = years.find(x => x.isCurrent)!;
        const created = entry(1000 + current.nextNumber, current.nextNumber, '2026-10-23', {
          direction: body.direction, subject: body.subject, counterparty: body.counterparty || null,
          createdBy: who.userId, createdByName: 'Eu Însumi',
        });
        entries.push(created);
        current.nextNumber += 1;
        current.usedCount += 1;
        return json(created, 201);
      }
      const cancelMatch = path.match(/^\/registry\/(\d+)\/cancel$/);
      if (req.method() === 'POST' && cancelMatch) {
        if (!String(body.reason ?? '').trim()) return fail('Scrie motivul anulării.');
        const target = entries.find(e => e.id === Number(cancelMatch[1]))!;
        Object.assign(target, { cancelledAt: '2026-10-23T10:00:00Z', cancelledByName: 'Eu Însumi', cancelReason: body.reason });
        years.find(x => x.year === target.year)!.cancelledCount += 1;
        return json(target);
      }
      const entryMatch = path.match(/^\/registry\/(\d+)$/);
      if (req.method() === 'PATCH' && entryMatch) {
        if (!String(body.subject ?? '').trim()) return fail('Scrie pentru ce e numărul.');
        const target = entries.find(e => e.id === Number(entryMatch[1]))!;
        if (target.cancelledAt) return fail(`Numărul ${target.number} este deja anulat.`, 409);
        Object.assign(target, { subject: body.subject, counterparty: body.counterparty });
        return json(target);
      }
      const startMatch = path.match(/^\/registry\/years\/(\d{4})\/start$/);
      if (req.method() === 'PUT' && startMatch) {
        const target = years.find(x => x.year === Number(startMatch[1]))!;
        Object.assign(target, { startNumber: body.startNumber, nextNumber: body.startNumber, startConfirmed: true });
        return json(target);
      }
      const closeMatch = path.match(/^\/registry\/years\/(\d{4})\/close$/);
      if (req.method() === 'POST' && closeMatch) {
        const target = years.find(x => x.year === Number(closeMatch[1]))!;
        Object.assign(target, { closedAt: '2026-10-23T10:00:00Z', closingNote: `Anul ${target.year} a fost închis.` });
        return json(target);
      }
      if (req.method() === 'GET' && /^\/registry\/years\/\d{4}\/pdf$/.test(path)) {
        return route.fulfill({ status: 200, contentType: 'application/pdf', body: Buffer.from('%PDF-1.4\n%%EOF') });
      }
      return json([]);
    },
  );
  return calls;
}
