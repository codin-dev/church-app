import { beforeEach, describe, expect, it, vi } from 'vitest';

const { query, invalidateAccess } = vi.hoisted(() => ({ query: vi.fn(), invalidateAccess: vi.fn() }));
vi.mock('../../config/database', () => ({ pool: { query } }));
vi.mock('../accessCache', () => ({ invalidateAccess }));

import { autoAssignClaimRoles } from '../autoRoles';

const ROLES: Record<string, { id: number; display_name: string }> = {
  member: { id: 40, display_name: 'Membru' },
  pastor: { id: 20, display_name: 'Pastor' },
};

// Servant types by name: what the code checks is the capability, never the name
const TYPES: Record<string, Record<string, unknown>> = {
  Pastor: { id: 1, name: 'Pastor', sort_order: 1, leads_church: true, signs_documents: true, requires_male: true },
  Preot: { id: 2, name: 'Preot', sort_order: 1, leads_church: true, signs_documents: true, requires_male: true },
  Diacon: { id: 3, name: 'Diacon', sort_order: 3, leads_church: false, signs_documents: false, requires_male: true },
};

beforeEach(() => {
  query.mockReset();
  query.mockImplementation(async (sql: string, params: unknown[]) => {
    if (/FROM roles WHERE name/.test(sql)) {
      const role = ROLES[params[0] as string];
      return { rows: role ? [role] : [] };
    }
    if (/FROM servant_types/.test(sql)) {
      const found = TYPES[params[0] as string];
      return { rows: found ? [found] : [] };
    }
    if (/INSERT INTO user_roles/.test(sql)) return { rowCount: 1, rows: [] };
    return { rows: [] };
  });
});

describe('autoAssignClaimRoles', () => {
  it('finds the member role by key, not by a fixed id', async () => {
    await autoAssignClaimRoles(5, null);
    const insert = query.mock.calls.find(c => /INSERT INTO user_roles/.test(c[0]));
    expect(insert?.[1]).toEqual([5, 40]);
    expect(query.mock.calls.some(c => /access_audit_log/.test(c[0]))).toBe(false);
  });

  it('a renamed leading position gives no leader role on a self-claim', async () => {
    await autoAssignClaimRoles(5, 'Preot');
    const inserts = query.mock.calls.filter(c => /INSERT INTO user_roles/.test(c[0])).map(c => c[1]);
    expect(inserts).toEqual([[5, 40]]);
  });

  it('a type without leads_church gets no pastor role', async () => {
    await autoAssignClaimRoles(5, 'Diacon');
    const inserts = query.mock.calls.filter(c => /INSERT INTO user_roles/.test(c[0])).map(c => c[1]);
    expect(inserts).toEqual([[5, 40]]);
    expect(query.mock.calls.some(c => /access_audit_log/.test(c[0]))).toBe(false);
  });

  it('a position that is not a type gets no pastor role', async () => {
    await autoAssignClaimRoles(5, 'pastor');
    const inserts = query.mock.calls.filter(c => /INSERT INTO user_roles/.test(c[0])).map(c => c[1]);
    expect(inserts).toEqual([[5, 40]]);
  });

  it('a leading position gives no leader role on a self-claim, and the case is logged as automatic', async () => {
    await autoAssignClaimRoles(5, 'Pastor');
    const inserts = query.mock.calls.filter(c => /INSERT INTO user_roles/.test(c[0])).map(c => c[1]);
    expect(inserts).toEqual([[5, 40]]);
    const audit = query.mock.calls.find(c => /access_audit_log/.test(c[0]));
    expect(audit?.[0]).toContain("'account_created'");
    expect(audit?.[1]).toEqual([5, JSON.stringify({ automatic: true, reason: 'self_claim', position: 'Pastor', leaderRoleWithheld: true })]);
  });
});
