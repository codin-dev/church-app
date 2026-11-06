import { beforeEach, describe, expect, it, vi } from 'vitest';

const { poolQuery } = vi.hoisted(() => ({ poolQuery: vi.fn() }));
vi.mock('../../config/database', () => ({ pool: { query: poolQuery } }));

import { ProjectContributionRepository } from '../ProjectContributionRepository';

describe('ProjectContributionRepository aggregates', () => {
  const repo = new ProjectContributionRepository();
  beforeEach(() => poolQuery.mockReset());

  it('stageTotals converts NUMERIC strings to numbers', async () => {
    poolQuery.mockResolvedValue({ rows: [
      { stage_id: 1, raised: '38450.00', count: '12', last_on: '2026-09-01' },
      { stage_id: 2, raised: '500.50', count: '1', last_on: null },
    ] });
    const totals = await repo.stageTotals(1);
    expect(totals.get(1)).toEqual({ raised: 38450, count: 12, lastOn: '2026-09-01' });
    expect(totals.get(2)!.raised).toBe(500.5);
    expect(typeof totals.get(1)!.raised).toBe('number');
  });

  it('projectTotals returns a number for an already aggregated sum', async () => {
    poolQuery.mockResolvedValue({ rows: [{ raised: '38950.50', count: '13', raised_this_month: '100.00' }] });
    const t = await repo.projectTotals(1);
    expect(t.raised).toBe(38950.5);
    expect(typeof t.raised).toBe('number');
    expect(t).toEqual({ raised: 38950.5, count: 13, raisedThisMonth: 100, lastCreatedAt: null });
  });

  it('projectTotals uses the Bucharest month and returns the newest contribution time', async () => {
    const created = new Date('2026-10-12T09:30:00Z');
    poolQuery.mockResolvedValue({ rows: [{ raised: '1', count: '1', raised_this_month: '1', last_created_at: created }] });
    const t = await repo.projectTotals(1);
    expect(t.lastCreatedAt).toBe('2026-10-12T09:30:00.000Z');
    const sql = poolQuery.mock.calls[0][0] as string;
    expect(sql).toContain("(now() AT TIME ZONE 'Europe/Bucharest')::date");
    expect(sql).not.toContain('CURRENT_DATE');
    expect(sql).toContain('MAX(created_at)');
  });

  it('monthlyCumulative accumulates monthly sums', async () => {
    poolQuery.mockResolvedValue({ rows: [{ month: '2026-06', sum: '6200.00' }, { month: '2026-07', sum: '8600.00' }] });
    expect(await repo.monthlyCumulative(1)).toEqual([
      { month: '2026-06', cumulative: 6200 }, { month: '2026-07', cumulative: 14800 },
    ]);
  });

  it('every read and aggregate query filters deleted rows', async () => {
    poolQuery.mockResolvedValue({ rows: [{ count: '0' }] });
    await repo.stageTotals(1);
    await repo.projectTotals(1);
    await repo.monthlyCumulative(1);
    await repo.forMember(1, 2);
    await repo.list(1, { page: 1, limit: 25 });
    expect(poolQuery.mock.calls.length).toBeGreaterThanOrEqual(6);
    for (const call of poolQuery.mock.calls) expect(call[0]).toContain('deleted_at IS NULL');
  });

  it('list orders newest first and paginates', async () => {
    poolQuery.mockResolvedValueOnce({ rows: [{ count: '30' }] }).mockResolvedValueOnce({ rows: [] });
    const res = await repo.list(1, { stageId: 'none', kind: 'aggregate', page: 2, limit: 10 });
    expect(res.total).toBe(30);
    const [sql, params] = poolQuery.mock.calls[1];
    expect(sql).toContain('ORDER BY c.contributed_on DESC, c.id DESC');
    expect(sql).toContain('c.stage_id IS NULL');
    expect(params.slice(-2)).toEqual([10, 10]);
  });
});
