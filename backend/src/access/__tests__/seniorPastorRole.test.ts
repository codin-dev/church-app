import { beforeEach, describe, expect, it, vi } from 'vitest';
import { syncSeniorPastorRole } from '../seniorPastorRole';

const query = vi.fn();
const db = { query } as never;

let holder: { id: number } | undefined;
let revokedUsers: number[];
let inserted: boolean;

beforeEach(() => {
  holder = { id: 7 };
  revokedUsers = [];
  inserted = true;
  query.mockReset();
  query.mockImplementation(async (sql: string) => {
    if (/FROM roles WHERE name/.test(sql)) return { rows: [{ id: 30, display_name: 'Pastor principal' }] };
    if (/FROM church_settings/.test(sql)) return { rows: holder ? [holder] : [] };
    if (/DELETE FROM user_roles/.test(sql)) return { rows: revokedUsers.map(user_id => ({ user_id })) };
    if (/INSERT INTO user_roles/.test(sql)) return { rowCount: inserted ? 1 : 0, rows: [] };
    return { rows: [] };
  });
});

const auditCalls = () => query.mock.calls.filter(c => /access_audit_log/.test(c[0])).map(c => c[1]);

describe('syncSeniorPastorRole', () => {
  it('moves the role from the previous senior pastor to the new one and logs both as automatic', async () => {
    revokedUsers = [3];
    const changed = await syncSeniorPastorRole(db, 1);

    expect(changed).toEqual([3, 7]);
    const remove = query.mock.calls.find(c => /DELETE FROM user_roles/.test(c[0]));
    expect(remove?.[1]).toEqual([30, 7]);
    const details = JSON.stringify({ roleName: 'Pastor principal', automatic: true, reason: 'senior_pastor' });
    expect(auditCalls()).toEqual([[1, 'role_revoked', 3, 30, details], [1, 'role_assigned', 7, 30, details]]);
  });

  it('takes the role from everyone when no senior pastor is picked', async () => {
    holder = undefined;
    revokedUsers = [7];
    const changed = await syncSeniorPastorRole(db, 1);

    expect(changed).toEqual([7]);
    expect(query.mock.calls.find(c => /DELETE FROM user_roles/.test(c[0]))?.[1]).toEqual([30, null]);
    expect(query.mock.calls.some(c => /INSERT INTO user_roles/.test(c[0]))).toBe(false);
  });

  it('changes and logs nothing when the senior pastor already holds the role', async () => {
    inserted = false;
    expect(await syncSeniorPastorRole(db, 1)).toEqual([]);
    expect(auditCalls()).toEqual([]);
  });

  it('does nothing when the role is missing', async () => {
    query.mockResolvedValue({ rows: [] });
    expect(await syncSeniorPastorRole(db, 1)).toEqual([]);
    expect(query).toHaveBeenCalledTimes(1);
  });
});
