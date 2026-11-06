import type { Page, Route } from '@playwright/test';

// Shared fixtures for the Users & access specs (access-*.spec.ts).

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
export const tokenFor = (roles: string[], permissions: string[] = []) =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ userId: 1, email: 'admin@biserica.ro', roles, permissions, exp: 4102444800 })}.sig`;

export const ROLES = {
  admin: { id: 1, key: 'admin', displayName: 'Administrator' },
  pastor: { id: 2, key: 'pastor', displayName: 'Pastor' },
  secretary: { id: 3, key: 'secretary', displayName: 'Secretar' },
  member: { id: 4, key: 'member', displayName: 'Membru' },
  media: { id: 7, key: 'media', displayName: 'Media' },
  cantaret: { id: 6, key: 'cantaret_view', displayName: 'Cântăreț – vizualizare' },
};

const user = (id: number, name: string, roles: (typeof ROLES)[keyof typeof ROLES][], extra: object = {}) => ({
  id, name, email: `${name.split(' ')[0].toLowerCase()}@example.ro`, hasRealEmail: true, isActive: true,
  lastLoginAt: '2026-10-15T08:00:00Z', memberId: id + 100, phone: `07220000${id}0`, roles, ...extra,
});

export const users = () => [
  user(1, 'Ion Exemplu', [ROLES.admin, ROLES.secretary, ROLES.member]),
  user(2, 'Ioan Pop', [ROLES.pastor, ROLES.member]),
  user(3, 'Vasile Toma', [ROLES.pastor, ROLES.member]),
  user(4, 'Andrei Marin', [ROLES.media, ROLES.cantaret, ROLES.member]),
  user(5, 'Mihai Stan', [ROLES.media, ROLES.member]),
  user(6, 'Maria Radu', [ROLES.member], { email: '0722000000@temp.church.ro', hasRealEmail: false, lastLoginAt: null }),
  user(8, 'Elena Vlad', [ROLES.member], { isActive: false }),
];

const summary = (role: (typeof ROLES)[keyof typeof ROLES], count: number, extra: object = {}) => {
  const holders = users().filter(u => u.roles.some(r => r.id === role.id));
  return {
    ...role, description: null, isSystem: ['admin', 'pastor', 'secretary', 'member'].includes(role.key),
    isAdmin: role.key === 'admin', userCount: count,
    sampleUsers: holders.slice(0, 4).map(u => ({ id: u.id, name: u.name, initials: u.name.split(' ').map(w => w[0]).join('') })),
    summary: role.key === 'admin' ? 'Acces complet' : 'Cântări (vede)', ...extra,
  };
};

export const roles = () => [
  summary(ROLES.admin, 1), summary(ROLES.pastor, 2), summary(ROLES.secretary, 1), summary(ROLES.member, 7),
  summary(ROLES.cantaret, 1), summary(ROLES.media, 2),
];

export const zones = () => ({
  zones: [
    { key: 'songs', group: 'ministry', label: 'Cântări și program serviciu', levels: { view: ['view_songs'], edit: ['manage_songs'], full: ['manage_song_categories'] } },
    { key: 'certificates', group: 'secretariat', label: 'Adeverințe', levels: { edit: ['issue_certificates'] }, approve: 'approve_certificates' },
    {
      key: 'document_registry', group: 'secretariat', label: 'Registru de intrare-ieșire',
      levels: { view: ['view_document_registry'], edit: ['take_registry_numbers'], full: ['manage_document_registry'] },
      approve: 'cancel_registry_numbers', approveLabel: 'poate anula numere',
    },
  ],
  groupLabels: { ministry: 'Slujire', secretariat: 'Secretariat', communication: 'Comunicare', assets: 'Bunuri', admin: 'Administrare' },
  descriptions: {
    view_songs: 'Vede cântările și acordurile', manage_songs: 'Adaugă și modifică cântări',
    manage_song_categories: 'Gestionează categoriile de cântări',
    issue_certificates: 'Emite adeverințe', approve_certificates: 'Aprobă adeverințe',
    view_document_registry: 'Vede registrul', take_registry_numbers: 'Cere numere din registru',
    manage_document_registry: 'Gestionează registrul', cancel_registry_numbers: 'Anulează numere din registru',
  },
});

const ROLE_PERMISSIONS: Record<number, string[]> = {
  1: [], 2: ['view_certificates', 'view_songs', 'issue_certificates'], 3: ['view_certificates', 'issue_certificates'],
  4: ['view_certificates', 'view_songs'], 6: ['view_certificates', 'view_songs'],
  7: ['view_certificates', 'view_songs', 'manage_songs'],
};

/** Role details as GET /access/roles/:id returns them; the zone states are left to the editor. */
export const roleDetails = () => new Map(roles().map(r => [r.id, { ...r, permissions: ROLE_PERMISSIONS[r.id] ?? [], zones: [] }]));

export type Calls = { method: string; path: string; body: unknown; search: string }[];

const ALL_ROLES = Object.values(ROLES);

export const detailOf = (u: ReturnType<typeof users>[number]) => ({
  ...u, hasPasskey: false, isFullAccess: u.roles.some(r => r.key === 'admin'),
  effective: u.roles.some(r => r.key === 'media')
    ? [{ zoneKey: 'songs', label: 'Cântări și program serviciu', level: 'edit', canApprove: false, sources: [ROLES.media] }]
    : [],
  recentChanges: [{ id: 1, action: 'role_assigned', actorName: 'Ion Exemplu', text: 'Ion Exemplu i-a dat rolul Media', createdAt: '2026-10-12T10:00:00Z' }],
});

export interface AccessOptions {
  /** Fail role revocations with this status and message (e.g. the last admin). */
  rejectRevoke?: { status: number; message: string };
}

export async function setupAccess(
  page: Page, tokenRoles: string[] = ['admin'], permissions: string[] = [], options: AccessOptions = {},
): Promise<Calls> {
  const calls: Calls = [];
  const people = users();
  const details = roleDetails();
  await page.addInitScript(t => localStorage.setItem('accessToken', t), tokenFor(tokenRoles, permissions));
  await page.route(
    url => url.pathname.includes('/api/v1/'),
    async (route: Route) => {
      const req = route.request();
      const url = new URL(req.url());
      const path = url.pathname.replace(/^.*\/api\/v1/, '');
      const json = (data: unknown, status = 200) => route.fulfill({ status, json: { success: status < 400, data } });
      calls.push({ method: req.method(), path, body: req.postData() ? req.postDataJSON() : null, search: url.search });
      if (path === '/auth/me') return json({ id: 1, email: 'admin@biserica.ro', roles: tokenRoles, permissions });
      if (!tokenRoles.includes('admin') && path.startsWith('/access')) {
        return route.fulfill({ status: 403, json: { success: false, message: 'Doar administratorii au acces aici' } });
      }
      if (path === '/access/users') return json(people);
      if (path === '/access/users/invite') return json({ userId: 20 }, 201);
      if (path === '/access/members-without-account') {
        return json([{ id: 150, name: 'Ana Pavel', email: 'ana.pavel@example.ro' }]);
      }
      const roleMatch = path.match(/^\/access\/users\/(\d+)\/roles\/(\d+)$/);
      if (roleMatch) {
        const person = people.find(u => u.id === Number(roleMatch[1]))!;
        const role = ALL_ROLES.find(r => r.id === Number(roleMatch[2]))!;
        if (req.method() === 'DELETE') {
          if (options.rejectRevoke) {
            return route.fulfill({ status: options.rejectRevoke.status, json: { success: false, message: options.rejectRevoke.message } });
          }
          person.roles = person.roles.filter(r => r.id !== role.id);
        } else if (!person.roles.some(r => r.id === role.id)) {
          person.roles = [...person.roles, role];
        }
        return json(detailOf(person));
      }
      const userMatch = path.match(/^\/access\/users\/(\d+)(\/[a-z-]+)?$/);
      if (userMatch) {
        const person = people.find(u => u.id === Number(userMatch[1]))!;
        if (userMatch[2] === '/deactivate') person.isActive = false;
        if (userMatch[2] === '/reactivate') person.isActive = true;
        return json(detailOf(person));
      }
      if (path === '/access/roles' && req.method() === 'POST') {
        const body = req.postDataJSON();
        const created = { ...details.get(7)!, ...body, id: 10, key: 'new_role', isSystem: false, userCount: 0, sampleUsers: [] };
        details.set(10, created);
        return json(created, 201);
      }
      if (path === '/access/roles') return json(roles());
      const roleDetailMatch = path.match(/^\/access\/roles\/(\d+)(\/duplicate)?$/);
      if (roleDetailMatch) {
        const role = details.get(Number(roleDetailMatch[1]))!;
        if (roleDetailMatch[2]) {
          const copy = { ...role, id: 9, key: `${role.key}_copy`, displayName: `Copie a ${role.displayName}`, isSystem: false, userCount: 0, sampleUsers: [] };
          details.set(9, copy);
          return json(copy, 201);
        }
        if (req.method() === 'PUT') Object.assign(role, req.postDataJSON());
        if (req.method() === 'DELETE') return route.fulfill({ status: 204 });
        return json(role);
      }
      if (path === '/access/zones') return json(zones());
      if (path === '/access/who-can') {
        return json({
          permission: url.searchParams.get('permission'), description: 'Emite adeverințe',
          people: [
            { userId: 1, name: 'Ion Exemplu', roles: [ROLES.admin, ROLES.secretary] },
            { userId: 2, name: 'Ioan Pop', roles: [ROLES.pastor] },
          ],
        });
      }
      return json([]);
    },
  );
  return calls;
}
