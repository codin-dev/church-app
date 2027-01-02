import { beforeEach, expect, it, vi } from 'vitest';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('../../config/database', () => ({ pool: { query } }));

import { MemberRepository } from '../MemberRepository';

beforeEach(() => {
  query.mockReset().mockResolvedValueOnce({ rows: [{ total: '4' }] }).mockResolvedValueOnce({ rows: [] });
});

it('uses the same inactive predicate for the count and paginated list with bound filters', async () => {
  const result = await new MemberRepository().findAll({ memberStatus: 'inactive', isRegistered: false }, { page: 2, limit: 2 });
  expect(result.total).toBe(4);
  for (const [sql] of query.mock.calls) {
    expect(sql).toContain("deleted = false AND member_status != 'active' AND is_registered_member = $1");
  }
  expect(query.mock.calls[0][1]).toEqual([false]);
  expect(query.mock.calls[1][0]).toContain('LIMIT $2 OFFSET $3');
  expect(query.mock.calls[1][1]).toEqual([false, 2, 2]);
});
