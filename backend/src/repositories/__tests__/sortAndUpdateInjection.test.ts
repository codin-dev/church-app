import { beforeEach, describe, expect, it, vi } from 'vitest';

const { poolQuery } = vi.hoisted(() => ({ poolQuery: vi.fn() }));
vi.mock('../../config/database', () => ({ pool: { query: poolQuery } }));

import { MemberRepository } from '../MemberRepository';
import { SongRepository } from '../SongRepository';
import { InventoryRepository } from '../InventoryRepository';

const INJECTED = '(SELECT 1)';
const sqlOf = (marker: string) => String(poolQuery.mock.calls.find(([q]) => String(q).includes(marker))![0]);

beforeEach(() => {
  poolQuery.mockReset().mockImplementation(async (sql: string) =>
    (/COUNT\(\*\)/.test(sql) ? { rows: [{ total: '0', count: '0' }] } : { rows: [{ id: 1 }] }));
});

describe('member list sorting', () => {
  const list = (sortBy: string, sortOrder: string) => new MemberRepository().findAll(
    {}, { page: 1, limit: 10, sortBy, sortOrder: sortOrder as 'ASC' });

  it('keeps a known column and direction', async () => {
    await list('phone_number', 'DESC');
    expect(sqlOf('ORDER BY')).toMatch(/ORDER BY phone_number DESC/);
  });

  it('never puts an unknown sort value into the SQL text', async () => {
    await list(INJECTED, `ASC, ${INJECTED}`);
    const sql = sqlOf('ORDER BY');
    expect(sql).not.toContain(INJECTED);
    expect(sql).toMatch(/ORDER BY full_name ASC/);
  });
});

describe('song list sorting', () => {
  const list = (sortField: string, sortDirection: string) => new SongRepository().getAll(
    { page: 1, limit: 10, sortField, sortDirection: sortDirection as 'asc' });

  it('keeps a known column and maps the category name', async () => {
    await list('category_name', 'asc');
    expect(sqlOf('ORDER BY')).toMatch(/ORDER BY sc\.name ASC/);
  });

  it('never puts an unknown sort value into the SQL text', async () => {
    await list(`id, ${INJECTED}`, `, ${INJECTED}`);
    const sql = sqlOf('ORDER BY');
    expect(sql).not.toContain(INJECTED);
    expect(sql).toMatch(/ORDER BY s\.created_at DESC/);
  });
});

describe('inventory update', () => {
  it('writes only known columns and never a key taken from the request', async () => {
    await new InventoryRepository().update(1, {
      name: 'Scaun', [`name = ${INJECTED}, notes`]: 'x', deleted: true, created_by: 9, updated_by: 2,
    } as never);
    const sql = sqlOf('UPDATE inventory_items');
    expect(sql).not.toContain(INJECTED);
    expect(sql).not.toContain(INJECTED);
    expect(sql).toMatch(/SET name = \$1, updated_by = \$2\s+WHERE/);
  });
});
