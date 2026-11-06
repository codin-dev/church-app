import { describe, expect, it, vi } from 'vitest';

vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));
vi.mock('../../repositories/AccessRoleRepository', () => ({
  AccessRoleRepository: class {
    findByKey = vi.fn(async () => ({ id: 1, key: 'pastor', displayName: 'Rol de test', isSystem: true }));
  },
}));

import { leaderOnlyMessage } from '../ServantLeadership';
import { roleNoteFor } from '../TemporaryPassword';

describe('messages that name the Pastor role', () => {
  it("use the role's own display name, not the leader title of the servant type", async () => {
    expect(await leaderOnlyMessage()).toContain('rolul Rol de test');
    expect(await roleNoteFor({ pending: true, leads: true })).toContain('rolul Rol de test');
    expect(await roleNoteFor({ pending: false, leads: true })).toContain('rolul Rol de test');
  });
});
