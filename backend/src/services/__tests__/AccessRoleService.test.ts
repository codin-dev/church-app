import { beforeEach, describe, expect, it, vi } from 'vitest';

const { client, connect, invalidateAccess } = vi.hoisted(() => ({
  client: { query: vi.fn(), release: vi.fn() },
  connect: vi.fn(),
  invalidateAccess: vi.fn(),
}));

vi.mock('../../config/database', () => ({ pool: { connect, query: vi.fn() } }));
vi.mock('../../access/accessCache', () => ({ invalidateAccess }));

import { AccessRoleService, roleKeyFrom } from '../AccessRoleService';

function role(overrides: Record<string, unknown>) {
  return {
    id: 10, key: 'media', displayName: 'Media', description: null, isSystem: false, isAdmin: false,
    userCount: 0, sampleUsers: [], summary: '', permissions: ['view_songs'], zones: [], ...overrides,
  };
}

function makeDeps() {
  return {
    roles: {
      findById: vi.fn().mockResolvedValue(role({})),
      allKeys: vi.fn().mockResolvedValue(new Set(['admin', 'pastor', 'media'])),
      existsDisplayName: vi.fn().mockResolvedValue(false),
      permissionCatalog: vi.fn().mockResolvedValue({
        view_songs: 'Vede cântările', manage_songs: 'Adaugă cântări', view_certificates: 'Vede adeverințele proprii',
        manage_roles: 'Gestionează roluri', view_events: 'Vede evenimente',
      }),
      create: vi.fn().mockResolvedValue(11),
      update: vi.fn(),
      setPermissions: vi.fn(),
      delete: vi.fn().mockResolvedValue([3, 4]),
      listSummaries: vi.fn(),
      whoCan: vi.fn(),
    },
    audit: { insert: vi.fn() },
  };
}

let deps: ReturnType<typeof makeDeps>;
let service: AccessRoleService;

beforeEach(() => {
  vi.clearAllMocks();
  connect.mockResolvedValue(client);
  deps = makeDeps();
  service = new AccessRoleService(deps as never);
});

describe('roleKeyFrom', () => {
  it('collapses long separators before trimming and keeps the fallback unique', () => {
    const many = '_'.repeat(100_000);
    expect(roleKeyFrom(many + 'A' + many + 'B' + many, new Set())).toBe('a_b');
    expect(roleKeyFrom(many, new Set(['role']))).toBe('role_2');
  });
  it('builds an ASCII key without diacritics', () => {
    expect(roleKeyFrom('Cântăreț – ajutor', new Set())).toBe('cantaret_ajutor');
  });

  it('adds a numeric suffix when the key is taken', () => {
    expect(roleKeyFrom('Media', new Set(['media']))).toBe('media_2');
  });
});

describe('protected roles', () => {
  it('refuses to edit the admin role', async () => {
    deps.roles.findById.mockResolvedValue(role({ key: 'admin', isAdmin: true, isSystem: true }));
    await expect(service.update(7, 1, { permissions: [] })).rejects.toMatchObject({
      statusCode: 400, message: 'Rolul Administrator are acces complet și nu se poate modifica.',
    });
  });

  it('refuses to delete a system role', async () => {
    deps.roles.findById.mockResolvedValue(role({ key: 'pastor', isSystem: true }));
    await expect(service.remove(7, 2)).rejects.toMatchObject({
      statusCode: 400, message: 'Rolurile de bază nu se pot șterge.',
    });
  });

  it('lets pastor be edited but ignores a new display name', async () => {
    deps.roles.findById.mockResolvedValue(role({ id: 2, key: 'pastor', displayName: 'Pastor', isSystem: true }));
    await service.update(7, 2, { displayName: 'Păstor', description: 'Conduce biserica' });
    expect(deps.roles.update).toHaveBeenCalledWith(client, 2, { displayName: undefined, description: 'Conduce biserica' });
  });
});

describe('permission validation', () => {
  it('refuses admin-only permissions on a role', async () => {
    await expect(service.create(7, { displayName: 'Ajutor', description: null, permissions: ['manage_roles'] }))
      .rejects.toMatchObject({ statusCode: 400, message: 'Accesul la utilizatori și roluri e rezervat administratorilor.' });
  });

  it('refuses unknown permissions', async () => {
    await expect(service.create(7, { displayName: 'Ajutor', description: null, permissions: ['fly_planes'] }))
      .rejects.toMatchObject({ statusCode: 400, message: 'Permisiune necunoscută: fly_planes' });
  });

  it('refuses a duplicate display name', async () => {
    deps.roles.existsDisplayName.mockResolvedValue(true);
    await expect(service.create(7, { displayName: 'Media', description: null, permissions: [] }))
      .rejects.toMatchObject({ statusCode: 409, message: 'Există deja un rol cu acest nume.' });
  });
});

describe('audit', () => {
  it('logs role_deleted with the users who had the role and invalidates everyone', async () => {
    await service.remove(7, 10);
    expect(deps.audit.insert).toHaveBeenCalledWith(client, expect.objectContaining({
      actorUserId: 7, action: 'role_deleted', details: { roleName: 'Media', userIds: [3, 4] },
    }));
    expect(invalidateAccess).toHaveBeenCalledWith();
  });

  it('logs the added and removed permissions and keeps base permissions', async () => {
    deps.roles.findById.mockResolvedValue(role({ permissions: ['view_songs', 'view_certificates'] }));
    await service.update(7, 10, { permissions: ['view_events'] });
    expect(deps.roles.setPermissions).toHaveBeenCalledWith(client, 10, ['view_certificates', 'view_events']);
    expect(deps.audit.insert).toHaveBeenCalledWith(client, expect.objectContaining({
      action: 'role_permissions_changed', targetRoleId: 10,
      details: { roleName: 'Media', added: ['view_events'], removed: ['view_songs'] },
    }));
    expect(invalidateAccess).toHaveBeenCalledWith();
  });
});

describe('audit of role edits', () => {
  const auditActions = () => deps.audit.insert.mock.calls.map(([, entry]) => entry.action);

  it('logs only the permission change when name and description are sent unchanged', async () => {
    await service.update(7, 10, { displayName: 'Media', description: null, permissions: ['view_events'] });
    expect(auditActions()).toEqual(['role_permissions_changed']);
    expect(deps.roles.update).not.toHaveBeenCalled();
  });

  it('logs nothing when saving without any change', async () => {
    await service.update(7, 10, { displayName: 'Media', description: '  ', permissions: ['view_songs'] });
    expect(auditActions()).toEqual([]);
  });

  it('logs a rename with the name before and after', async () => {
    await service.update(7, 10, { displayName: 'Video', description: null, permissions: ['view_songs'] });
    expect(deps.audit.insert).toHaveBeenCalledWith(client, expect.objectContaining({
      action: 'role_updated', targetRoleId: 10,
      details: { roleName: 'Video', before: { displayName: 'Media' }, after: { displayName: 'Video' } },
    }));
  });
});

describe('duplicate', () => {
  it('names the copy and avoids existing names', async () => {
    deps.roles.existsDisplayName.mockImplementation(async (name: string) => name === 'Copie a Media');
    await service.duplicate(7, 10);
    expect(deps.roles.create).toHaveBeenCalledWith(client, expect.objectContaining({ displayName: 'Copie a Media 2' }));
  });
});
