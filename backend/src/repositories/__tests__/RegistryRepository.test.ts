import { beforeEach, describe, expect, it, vi } from 'vitest';

const { clientQuery, poolQuery } = vi.hoisted(() => ({ clientQuery: vi.fn(), poolQuery: vi.fn() }));
vi.mock('../../config/database', () => ({
  pool: { query: poolQuery, connect: async () => ({ query: clientQuery, release: () => {} }) },
}));

import { RegistryRepository } from '../RegistryRepository';
import type { AllocateInput } from '../../types/registry';

const NOW = new Date('2026-10-22T10:00:00Z');
const CONFIRMED = new Date('2026-10-01T08:00:00Z');
const INPUT: AllocateInput = { direction: 'out', category: 'manual', subject: 'Scrisoare', createdBy: 1 };
const ENTRY_ROW = {
  id: 5, year: 2026, number: 147, registered_on: '2026-10-22', direction: 'out', category: 'manual',
  subject: 'Scrisoare', counterparty: null, source_type: null, source_id: null, source_exists: true, source_rejected: false,
  linked_entry_id: null, linked_number: null, resolved_by_number: null, is_legacy_import: false,
  created_by: 1, created_by_name: 'Admin', cancelled_at: null, cancelled_by_name: null, cancel_reason: null,
};
const client = { query: clientQuery } as never;

const sqlCalls = () => clientQuery.mock.calls.map(([q]) => String(q));
const indexOfSql = (needle: string) => sqlCalls().findIndex(q => q.includes(needle));

function mockQueries(yearRow: Record<string, unknown>, existing: unknown[] = []) {
  clientQuery.mockImplementation(async (sql: string) => {
    if (sql.includes('FROM registry_years') && sql.includes('FOR UPDATE')) return { rows: [yearRow] };
    if (sql.includes('SELECT id FROM registry_entries WHERE source_type')) return { rows: existing };
    if (sql.includes('INSERT INTO registry_entries')) return { rows: [{ id: 5 }] };
    if (sql.includes('FROM registry_entries')) return { rows: [ENTRY_ROW] };
    return { rows: [] };
  });
}

describe('RegistryRepository.allocate', () => {
  beforeEach(() => {
    clientQuery.mockReset();
    poolQuery.mockReset();
  });

  it('locks the year row FOR UPDATE before incrementing', async () => {
    mockQueries({ year: 2026, next_number: 147, closed_at: null, start_confirmed_at: CONFIRMED });
    await new RegistryRepository().allocate(client, INPUT, NOW);
    const lock = sqlCalls().findIndex(q => q.includes('FROM registry_years') && q.includes('FOR UPDATE'));
    const insert = indexOfSql('INSERT INTO registry_entries');
    const bump = indexOfSql('UPDATE registry_years SET next_number');
    expect(lock).toBeGreaterThanOrEqual(0);
    expect(lock).toBeLessThan(insert);
    expect(insert).toBeLessThan(bump);
  });

  it('refuses a closed year', async () => {
    mockQueries({ year: 2026, next_number: 147, closed_at: new Date(), start_confirmed_at: CONFIRMED });
    await expect(new RegistryRepository().allocate(client, INPUT, NOW))
      .rejects.toThrow('Anul 2026 este închis.');
    expect(indexOfSql('INSERT INTO registry_entries')).toBe(-1);
  });

  it('returns the existing row for an already-registered source', async () => {
    mockQueries({ year: 2026, next_number: 147, closed_at: null, start_confirmed_at: CONFIRMED }, [{ id: 5 }]);
    const entry = await new RegistryRepository().allocate(
      client, { ...INPUT, category: 'certificate', sourceType: 'certificate', sourceId: 9 }, NOW);
    expect(entry.number).toBe(147);
    expect(indexOfSql('INSERT INTO registry_entries')).toBe(-1);
  });

  it('never hands back a cancelled number for a source', async () => {
    mockQueries({ year: 2026, next_number: 147, closed_at: null, start_confirmed_at: CONFIRMED });
    await new RegistryRepository().allocate(
      client, { ...INPUT, category: 'certificate', sourceType: 'certificate', sourceId: 9 }, NOW);
    const lookups = sqlCalls().filter(q => q.includes('SELECT id FROM registry_entries WHERE source_type'));
    expect(lookups).toHaveLength(2);
    for (const q of lookups) expect(q).toContain('AND cancelled_at IS NULL');
    expect(indexOfSql('INSERT INTO registry_entries')).toBeGreaterThan(-1);
  });

  it('stores a source type without an id and skips the source lookup', async () => {
    mockQueries({ year: 2026, next_number: 147, closed_at: null, start_confirmed_at: CONFIRMED }, [{ id: 99 }]);
    await new RegistryRepository().allocate(client, { ...INPUT, category: 'certificate', sourceType: 'certificate' }, NOW);
    expect(indexOfSql('SELECT id FROM registry_entries WHERE source_type')).toBe(-1);
    const insert = clientQuery.mock.calls.find(([q]) => String(q).includes('INSERT INTO registry_entries'))!;
    expect(insert[1][7]).toBe('certificate');
    expect(insert[1][8]).toBeNull();
  });

  it('re-checks the source after taking the year lock', async () => {
    let locked = false;
    clientQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM registry_years') && sql.includes('FOR UPDATE')) {
        locked = true;
        return { rows: [{ year: 2026, next_number: 148, closed_at: null, start_confirmed_at: CONFIRMED }] };
      }
      // A concurrent allocation commits while this one waits on the lock
      if (sql.includes('SELECT id FROM registry_entries WHERE source_type')) return { rows: locked ? [{ id: 5 }] : [] };
      if (sql.includes('FROM registry_entries')) return { rows: [ENTRY_ROW] };
      return { rows: [] };
    });
    const entry = await new RegistryRepository().allocate(
      client, { ...INPUT, category: 'certificate', sourceType: 'certificate', sourceId: 9 }, NOW);
    expect(entry.number).toBe(147);
    expect(indexOfSql('INSERT INTO registry_entries')).toBe(-1);
  });

  it('refuses to give a number before the start of the year is confirmed', async () => {
    mockQueries({ year: 2026, next_number: 147, closed_at: null, start_confirmed_at: null });
    await expect(new RegistryRepository().allocate(client, INPUT, NOW))
      .rejects.toThrow('Registrul nu a fost pornit: confirmă numărul de pornire în pagina Registru.');
    expect(indexOfSql('INSERT INTO registry_entries')).toBe(-1);
    expect(indexOfSql('UPDATE registry_years SET next_number')).toBe(-1);
  });

  it('creates a missing year already confirmed, starting at 1', async () => {
    mockQueries({ year: 2027, next_number: 1, closed_at: null, start_confirmed_at: CONFIRMED });
    await new RegistryRepository().allocate(client, INPUT, new Date('2027-01-01T08:00:00Z'));
    const create = clientQuery.mock.calls.find(([q]) => String(q).includes('INSERT INTO registry_years'))!;
    expect(String(create[0])).toMatch(/\(year, next_number, start_number, start_confirmed_at\)\s+VALUES \(\$1, 1, 1, NOW\(\)\)/);
    expect(create[1]).toEqual([2027]);
    expect(indexOfSql('INSERT INTO registry_entries')).toBeGreaterThan(-1);
  });
});

describe('RegistryRepository entry reads', () => {
  beforeEach(() => {
    clientQuery.mockReset();
    poolQuery.mockReset();
  });

  it('"resolved by" ignores cancelled rows', async () => {
    poolQuery.mockResolvedValue({ rows: [ENTRY_ROW] });
    await new RegistryRepository().findById(5);
    const sql = String(poolQuery.mock.calls[0][0]).replace(/\s+/g, ' ');
    expect(sql).toContain(
      '(SELECT MIN(r.number) FROM registry_entries r WHERE r.linked_entry_id = e.id AND r.cancelled_at IS NULL) AS resolved_by_number'
    );
  });

  it('reads whether the request was rejected from each request table', async () => {
    poolQuery.mockResolvedValue({ rows: [{ ...ENTRY_ROW, source_type: 'baptism_request', source_id: 9, source_rejected: true }] });
    const entry = await new RegistryRepository().findById(5);
    const sql = String(poolQuery.mock.calls[0][0]).replace(/\s+/g, ' ');
    for (const table of ['registration_requests', 'baptism_requests', 'certificate_requests']) {
      expect(sql).toContain(`FROM ${table} s WHERE s.id = e.source_id AND s.status = 'rejected'`);
    }
    expect(entry?.sourceRejected).toBe(true);
  });
});

describe('RegistryRepository letter sources', () => {
  beforeEach(() => poolQuery.mockReset());

  it('checks that a letter source still exists', async () => {
    poolQuery.mockResolvedValue({ rows: [{ ...ENTRY_ROW, source_type: 'letter', source_id: 3 }] });
    await new RegistryRepository().findById(5);
    const sql = String(poolQuery.mock.calls[0][0]).replace(/\s+/g, ' ');
    expect(sql).toContain("WHEN e.source_type = 'letter' THEN EXISTS (SELECT 1 FROM letters s WHERE s.id = e.source_id)");
  });
});

describe('RegistryRepository.findBySource', () => {
  beforeEach(() => poolQuery.mockReset());

  it('returns one row per source, the live one before any cancelled one', async () => {
    poolQuery.mockResolvedValue({ rows: [ENTRY_ROW] });
    await new RegistryRepository().findBySource('certificate', 9);
    const [sql, params] = poolQuery.mock.calls[0];
    expect(String(sql).replace(/\s+/g, ' ')).toMatch(
      /WHERE e\.source_type = \$1 AND e\.source_id = \$2 ORDER BY \(e\.cancelled_at IS NULL\) DESC, e\.id DESC LIMIT 1$/
    );
    expect(params).toEqual(['certificate', 9]);
  });

  it('maps a cancelled-only source to its cancelled row', async () => {
    poolQuery.mockResolvedValue({ rows: [{ ...ENTRY_ROW, cancelled_at: new Date('2026-10-23T08:00:00Z') }] });
    const entry = await new RegistryRepository().findBySource('certificate', 9);
    expect(entry?.cancelledAt).toBe('2026-10-23T08:00:00.000Z');
  });
});

describe('RegistryRepository writes', () => {
  beforeEach(() => clientQuery.mockReset());

  it('closeYear only closes an open year and says whether it did', async () => {
    clientQuery.mockResolvedValueOnce({ rowCount: 1, rows: [] }).mockResolvedValueOnce({ rowCount: 0, rows: [] });
    const repo = new RegistryRepository();
    await expect(repo.closeYear(client, 2025, 9, 'note')).resolves.toBe(true);
    await expect(repo.closeYear(client, 2025, 9, 'note')).resolves.toBe(false);
    expect(String(clientQuery.mock.calls[0][0])).toContain('WHERE year = $1 AND closed_at IS NULL');
  });

  it('updateText leaves a cancelled row alone', async () => {
    clientQuery.mockResolvedValue({ rowCount: 0, rows: [] });
    await expect(new RegistryRepository().updateText(client, 5, { subject: 'x', counterparty: null })).resolves.toBeNull();
    expect(String(clientQuery.mock.calls[0][0])).toContain('WHERE id = $1 AND cancelled_at IS NULL');
  });

  it('yearSummary counts legacy imports apart from the registry numbers', async () => {
    clientQuery.mockResolvedValue({ rows: [{ start_number: 58, next_number: 61, used: 3, cancelled: 1, legacy: 2 }] });
    await expect(new RegistryRepository().yearSummary(client, 2026)).resolves.toEqual({
      startNumber: 58, nextNumber: 61, usedCount: 3, cancelledCount: 1, legacyCount: 2,
    });
    const sql = String(clientQuery.mock.calls[0][0]);
    expect(sql).toContain('FILTER (WHERE NOT e.is_legacy_import)');
    expect(sql).toContain('FILTER (WHERE e.is_legacy_import)');
  });
});
