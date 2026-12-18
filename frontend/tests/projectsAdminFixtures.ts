import type { Page, Route } from '@playwright/test';

// Shared fixtures for the dashboard project specs (projects-admin*.spec.ts).

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
export const tokenFor = (permissions: string[]) =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ userId: 1, email: 'a@b.ro', roles: ['secretary'], permissions, exp: 4102444800 })}.sig`;

export const fixed = (raised: number, target: number) => ({
  mode: 'fixed' as const, raised, target,
  remaining: Math.max(0, target - raised),
  pct: Math.min(100, Math.round((raised / target) * 100)),
  reached: raised >= target,
});
export const none = (raised: number) => ({ mode: 'none' as const, raised });

export function stage(id: number, position: number, title: string, status: string, progress: object, isPublic = true) {
  return {
    id, position, title, description: null, status, targetMode: (progress as { mode: string }).mode,
    displayStyle: 'bar', brickValue: null, completedAt: null, progress, contributionCount: 3,
    lastContributionOn: '2026-10-12', isPublic,
    targetAmount: (progress as { target?: number }).target ?? null, autoThresholds: true, thresholds: [],
    raised: (progress as { raised: number }).raised,
  };
}

export const project = () => ({
  id: 1, title: 'Clădirea nouă a bisericii', slug: 'cladirea-noua', description: 'Un loc de închinare.',
  visibility: 'public', status: 'active', contributionInfo: null,
  totalRaised: 612450, contributionCount: 180, raisedThisMonth: 14200,
  stages: [
    stage(1, 1, 'Fundația', 'completed', fixed(120000, 120000)),
    stage(2, 2, 'Structura', 'completed', fixed(310000, 310000)),
    stage(3, 3, 'Acoperișul', 'completed', fixed(144000, 144000)),
    stage(4, 4, 'Grupurile sanitare', 'active', fixed(38450, 60000)),
    stage(5, 5, 'Încălzirea', 'planned', none(0), false),
    stage(6, 6, 'Finisajele', 'planned', none(0), false),
  ],
  recentContributions: [
    { id: 9, projectId: 1, stageId: 4, stageTitle: 'Grupurile sanitare', kind: 'aggregate', amount: 3200,
      contributedOn: '2026-10-12', memberId: null, memberName: null, method: null,
      description: 'Colecta de duminică', envelopeCount: 41, internalNote: null, createdAt: '2026-10-12T10:00:00Z' },
  ],
});

export type Calls = { method: string; path: string; body: unknown; search?: string }[];

export async function setup(
  page: Page, permissions: string[], overrides: Partial<ReturnType<typeof project>> = {},
): Promise<Calls> {
  const calls: Calls = [];
  const state = { ...project(), ...overrides };
  await page.addInitScript(t => localStorage.setItem('accessToken', t), tokenFor(permissions));
  await page.route(
    url => url.pathname.includes('/api/v1/'),
    async (route: Route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname.replace(/^.*\/api\/v1/, '');
      const json = (data: unknown, status = 200) => route.fulfill({ status, json: { success: true, data } });
      if (req.method() === 'GET' && path === '/projects') {
        return json([{ id: 1, title: state.title, slug: state.slug, visibility: state.visibility, status: 'active',
          totalRaised: 612450, currentStage: { title: 'Grupurile sanitare', progress: fixed(38450, 60000) } }]);
      }
      if (req.method() === 'GET' && path === '/projects/1') return json(state);
      const search = new URL(req.url()).search;
      if (path === '/members/search' && req.method() === 'POST') {
        calls.push({ method: 'POST', path, body: req.postDataJSON(), search });
        return json({ members: [{ id: 12, first_name: 'Ion', last_name: 'Popescu', full_name: 'Popescu Ion' }],
          pagination: { total: 1, page: 1, totalPages: 1, limit: 8 } });
      }
      if (path === '/projects/1/contributions' && req.method() === 'GET') {
        calls.push({ method: 'GET', path, body: null, search });
        return json({ items: state.recentContributions, total: 1, page: 1, limit: 20 });
      }
      if (path === '/projects/1/contributions' && req.method() === 'POST') {
        calls.push({ method: 'POST', path, body: req.postDataJSON() });
        return json({ id: 20 }, 201);
      }
      if (path === '/projects/1/contributions/7') {
        if (req.method() === 'GET') return json({ ...state.recentContributions[0], id: 7, kind: 'individual', amount: 500, memberId: 12,
          memberName: 'Popescu Ion', method: 'cash', description: null, envelopeCount: null });
        calls.push({ method: req.method(), path, body: req.method() === 'DELETE' ? null : req.postDataJSON() });
        return req.method() === 'DELETE' ? route.fulfill({ status: 204 }) : json({ ok: true });
      }
      if (req.method() === 'PUT' && path.startsWith('/projects/1')) {
        const body = req.postDataJSON();
        calls.push({ method: 'PUT', path, body });
        if (path === '/projects/1' && body.visibility) state.visibility = body.visibility;
        if (path === '/projects/1' && body.status) state.status = body.status;
        return json({ ok: true });
      }
      if (req.method() === 'POST' && path === '/projects/1/stages') {
        calls.push({ method: 'POST', path, body: req.postDataJSON() });
        return json({ id: 7 }, 201);
      }
      if (req.method() === 'DELETE' && path.startsWith('/projects/1/stages/')) {
        calls.push({ method: 'DELETE', path, body: null });
        return route.fulfill({ status: 409, json: { success: false, message: 'Etapa are contribuții. Mută-le sau arhivează proiectul.' } });
      }
      return json([]);
    },
  );
  return calls;
}

export const MANAGE = ['view_projects', 'manage_projects', 'manage_contributions'];
