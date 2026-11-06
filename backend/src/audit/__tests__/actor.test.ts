import { beforeEach, describe, expect, it, vi } from 'vitest';

const { query, release } = vi.hoisted(() => ({ query: vi.fn(), release: vi.fn() }));

vi.mock('../../config/database', () => ({
  pool: { connect: vi.fn(async () => ({ query, release })) },
}));

import { withAuditActor } from '../actor';

describe('withAuditActor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    query.mockResolvedValue({ rows: [] });
  });

  it('names the actor inside the transaction, before the work runs', async () => {
    await withAuditActor({ userId: 5, source: 'import' }, client => client.query('UPDATE members SET notes = 1'));

    expect(query.mock.calls.map(c => c[0])).toEqual([
      'BEGIN',
      expect.stringContaining("set_config('app.actor_user_id', $1, true)"),
      'UPDATE members SET notes = 1',
      'COMMIT',
    ]);
    expect(query.mock.calls[1][1]).toEqual(['5', 'import']);
    expect(release).toHaveBeenCalled();
  });

  it('leaves the actor empty when nobody is signed in', async () => {
    await withAuditActor({ userId: null }, async () => undefined);

    expect(query.mock.calls[1][1]).toEqual(['', '']);
  });

  it('rolls back the change when the work fails', async () => {
    await expect(withAuditActor({ userId: 5 }, async () => { throw new Error('boom'); })).rejects.toThrow('boom');

    expect(query).toHaveBeenLastCalledWith('ROLLBACK');
  });
});
