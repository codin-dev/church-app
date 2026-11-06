import type { PoolClient } from 'pg';
import { pool } from '../config/database';
import { ConflictError } from '../utils/errors';
import { registryDateFor } from '../utils/registryDate';
import type {
  AllocateInput, RegistryEntryDto, RegistryListFilter, RegistrySourceType, RegistryYearDto, RegistryYearSummary,
} from '../types/registry';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = Pick<PoolClient, 'query'>;

const iso = (v: unknown): string | null =>
  v === null || v === undefined ? null : v instanceof Date ? v.toISOString() : String(v);

const ENTRY_SELECT = `
  SELECT e.id, e.year, e.number, to_char(e.registered_on, 'YYYY-MM-DD') AS registered_on,
         e.direction, e.category, e.subject, e.counterparty, e.source_type, e.source_id,
         CASE
           WHEN e.source_id IS NULL THEN TRUE
           WHEN e.source_type = 'registration_request' THEN EXISTS (SELECT 1 FROM registration_requests s WHERE s.id = e.source_id)
           WHEN e.source_type = 'baptism_request' THEN EXISTS (SELECT 1 FROM baptism_requests s WHERE s.id = e.source_id)
           WHEN e.source_type = 'certificate_request' THEN EXISTS (SELECT 1 FROM certificate_requests s WHERE s.id = e.source_id)
           WHEN e.source_type = 'certificate' THEN EXISTS (SELECT 1 FROM certificates s WHERE s.id = e.source_id)
           WHEN e.source_type = 'letter' THEN EXISTS (SELECT 1 FROM letters s WHERE s.id = e.source_id)
           ELSE TRUE
         END AS source_exists,
         CASE e.source_type
           WHEN 'registration_request' THEN EXISTS (SELECT 1 FROM registration_requests s WHERE s.id = e.source_id AND s.status = 'rejected')
           WHEN 'baptism_request' THEN EXISTS (SELECT 1 FROM baptism_requests s WHERE s.id = e.source_id AND s.status = 'rejected')
           WHEN 'certificate_request' THEN EXISTS (SELECT 1 FROM certificate_requests s WHERE s.id = e.source_id AND s.status = 'rejected')
           ELSE FALSE
         END AS source_rejected,
         e.linked_entry_id, l.number AS linked_number,
         (SELECT MIN(r.number) FROM registry_entries r
          WHERE r.linked_entry_id = e.id AND r.cancelled_at IS NULL) AS resolved_by_number,
         e.is_legacy_import, e.created_by,
         COALESCE(cm.full_name, cu.display_name, cu.email) AS created_by_name,
         e.cancelled_at,
         COALESCE(xm.full_name, xu.display_name, xu.email) AS cancelled_by_name,
         e.cancel_reason
  FROM registry_entries e
  LEFT JOIN registry_entries l ON l.id = e.linked_entry_id
  LEFT JOIN users cu ON cu.id = e.created_by
  LEFT JOIN members cm ON cm.id = cu.member_id
  LEFT JOIN users xu ON xu.id = e.cancelled_by
  LEFT JOIN members xm ON xm.id = xu.member_id`;

const mapEntry = (r: any): RegistryEntryDto => ({
  id: r.id,
  year: r.year,
  number: r.number,
  registeredOn: r.registered_on,
  direction: r.direction,
  category: r.category,
  subject: r.subject,
  counterparty: r.counterparty,
  sourceType: r.source_type,
  sourceId: r.source_id,
  sourceExists: r.source_exists,
  sourceRejected: r.source_rejected,
  linkedEntryId: r.linked_entry_id,
  linkedNumber: r.linked_number,
  resolvedByNumber: r.resolved_by_number,
  isLegacyImport: r.is_legacy_import,
  createdBy: r.created_by,
  createdByName: r.created_by_name,
  cancelledAt: iso(r.cancelled_at),
  cancelledByName: r.cancelled_by_name,
  cancelReason: r.cancel_reason,
});

const YEAR_SELECT = `
  SELECT y.year, y.next_number, y.start_number, y.start_confirmed_at, y.closed_at,
         COALESCE(bm.full_name, bu.display_name, bu.email) AS closed_by_name, y.closing_note,
         (SELECT COUNT(*)::int FROM registry_entries e WHERE e.year = y.year) AS used_count,
         (SELECT COUNT(*)::int FROM registry_entries e WHERE e.year = y.year AND e.cancelled_at IS NOT NULL) AS cancelled_count
  FROM registry_years y
  LEFT JOIN users bu ON bu.id = y.closed_by
  LEFT JOIN members bm ON bm.id = bu.member_id`;

const mapYear = (r: any): RegistryYearDto => ({
  year: r.year,
  nextNumber: r.next_number,
  startNumber: r.start_number,
  startConfirmed: r.start_confirmed_at !== null,
  closedAt: iso(r.closed_at),
  closedByName: r.closed_by_name,
  closingNote: r.closing_note,
  usedCount: r.used_count,
  cancelledCount: r.cancelled_count,
  isCurrent: r.year === registryDateFor(new Date()).year,
});

export class RegistryRepository {
  private async fetchEntry(db: Db, where: string, params: unknown[], orderBy = ''): Promise<RegistryEntryDto | null> {
    const { rows } = await db.query(`${ENTRY_SELECT} WHERE ${where}${orderBy}`, params);
    return rows[0] ? mapEntry(rows[0]) : null;
  }

  /** The source's live number; a cancelled one is never handed back, so a re-issue gets a fresh number. */
  private async findRegisteredSource(client: PoolClient, input: AllocateInput): Promise<RegistryEntryDto | null> {
    if (!input.sourceType || input.sourceId === undefined) return null;
    const { rows } = await client.query(
      'SELECT id FROM registry_entries WHERE source_type = $1 AND source_id = $2 AND cancelled_at IS NULL',
      [input.sourceType, input.sourceId]
    );
    return rows[0] ? this.fetchEntry(client, 'e.id = $1', [rows[0].id]) : null;
  }

  /**
   * Takes the next number of the Bucharest year, or returns the row already taken for the same source.
   * A year this creates starts at 1 and needs no confirmation; the seeded first year waits until the
   * secretary confirms its start number, so no number is given below one handed out before the registry.
   */
  async allocate(client: PoolClient, input: AllocateInput, now?: Date): Promise<RegistryEntryDto> {
    const early = await this.findRegisteredSource(client, input);
    if (early) return early;

    const { year, date } = registryDateFor(now ?? new Date());
    await client.query(
      `INSERT INTO registry_years (year, next_number, start_number, start_confirmed_at)
       VALUES ($1, 1, 1, NOW()) ON CONFLICT (year) DO NOTHING`,
      [year]
    );
    const { rows: yearRows } = await client.query(
      'SELECT next_number, closed_at, start_confirmed_at FROM registry_years WHERE year = $1 FOR UPDATE',
      [year]
    );
    if (!yearRows[0]) throw new Error(`Rândul pentru anul ${year} lipsește din registru.`);
    // Re-check under the lock: a concurrent allocation for the same source may have committed meanwhile.
    const raced = await this.findRegisteredSource(client, input);
    if (raced) return raced;
    if (yearRows[0].closed_at) throw new ConflictError(`Anul ${year} este închis.`);
    if (!yearRows[0].start_confirmed_at) {
      throw new ConflictError('Registrul nu a fost pornit: confirmă numărul de pornire în pagina Registru.');
    }
    const number: number = yearRows[0].next_number;

    const { rows } = await client.query(
      `INSERT INTO registry_entries
         (year, number, registered_on, direction, category, subject, counterparty,
          source_type, source_id, linked_entry_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [year, number, date, input.direction, input.category, input.subject, input.counterparty ?? null,
        input.sourceType ?? null, input.sourceId ?? null, input.linkedEntryId ?? null, input.createdBy]
    );
    await client.query('UPDATE registry_years SET next_number = next_number + 1 WHERE year = $1', [year]);
    return (await this.fetchEntry(client, 'e.id = $1', [rows[0].id]))!;
  }

  findById(id: number): Promise<RegistryEntryDto | null> {
    return this.fetchEntry(pool, 'e.id = $1', [id]);
  }

  /**
   * The source's current number: its live row, else its latest cancelled one (a source keeps its
   * cancelled numbers when it is re-issued, but has at most one live row).
   */
  findBySource(sourceType: RegistrySourceType, sourceId: number): Promise<RegistryEntryDto | null> {
    return this.fetchEntry(
      pool, 'e.source_type = $1 AND e.source_id = $2', [sourceType, sourceId],
      ' ORDER BY (e.cancelled_at IS NULL) DESC, e.id DESC LIMIT 1'
    );
  }

  async list(filter: RegistryListFilter): Promise<RegistryEntryDto[]> {
    const where = ['e.year = $1'];
    const params: unknown[] = [filter.year];
    if (filter.direction) {
      params.push(filter.direction);
      where.push(`e.direction = $${params.length}`);
    }
    if (filter.cancelled === true) where.push('e.cancelled_at IS NOT NULL');
    const q = filter.q?.trim();
    if (q) {
      params.push(`%${q.replace(/[\\%_]/g, '\\$&')}%`);
      const like = `$${params.length}`;
      let match = `e.subject ILIKE ${like} OR e.counterparty ILIKE ${like}`;
      if (/^\d{1,9}$/.test(q)) {
        params.push(Number(q));
        match += ` OR e.number = $${params.length}`;
      }
      where.push(`(${match})`);
    }
    const { rows } = await pool.query(`${ENTRY_SELECT} WHERE ${where.join(' AND ')} ORDER BY e.number DESC`, params);
    return rows.map(mapEntry);
  }

  async listYears(): Promise<RegistryYearDto[]> {
    const { rows } = await pool.query(`${YEAR_SELECT} ORDER BY y.year DESC`);
    return rows.map(mapYear);
  }

  async getYear(year: number): Promise<RegistryYearDto | null> {
    const { rows } = await pool.query(`${YEAR_SELECT} WHERE y.year = $1`, [year]);
    return rows[0] ? mapYear(rows[0]) : null;
  }

  async cancel(client: PoolClient, id: number, userId: number | null, reason: string): Promise<RegistryEntryDto | null> {
    const { rowCount } = await client.query(
      `UPDATE registry_entries
       SET cancelled_at = NOW(), cancelled_by = $2, cancel_reason = $3, updated_at = NOW()
       WHERE id = $1 AND cancelled_at IS NULL`,
      [id, userId, reason]
    );
    return rowCount ? this.fetchEntry(client, 'e.id = $1', [id]) : null;
  }

  async updateText(
    client: PoolClient, id: number, text: { subject: string; counterparty: string | null }
  ): Promise<RegistryEntryDto | null> {
    const { rowCount } = await client.query(
      `UPDATE registry_entries SET subject = $2, counterparty = $3, updated_at = NOW()
       WHERE id = $1 AND cancelled_at IS NULL`,
      [id, text.subject, text.counterparty]
    );
    return rowCount ? this.fetchEntry(client, 'e.id = $1', [id]) : null;
  }

  /** False when the year was already closed (or has no row). */
  async closeYear(client: PoolClient, year: number, userId: number, note: string | null): Promise<boolean> {
    const { rowCount } = await client.query(
      `UPDATE registry_years SET closed_at = NOW(), closed_by = $2, closing_note = $3
       WHERE year = $1 AND closed_at IS NULL`,
      [year, userId, note]
    );
    return (rowCount ?? 0) > 0;
  }

  /** Figures for the closing note, read on the caller's (locking) transaction. */
  async yearSummary(client: PoolClient, year: number): Promise<RegistryYearSummary> {
    const { rows } = await client.query(
      `SELECT y.start_number, y.next_number,
              COUNT(e.id) FILTER (WHERE NOT e.is_legacy_import)::int AS used,
              COUNT(e.id) FILTER (WHERE NOT e.is_legacy_import AND e.cancelled_at IS NOT NULL)::int AS cancelled,
              COUNT(e.id) FILTER (WHERE e.is_legacy_import)::int AS legacy
       FROM registry_years y
       LEFT JOIN registry_entries e ON e.year = y.year
       WHERE y.year = $1
       GROUP BY y.year`,
      [year]
    );
    const r = rows[0];
    return {
      startNumber: r.start_number, nextNumber: r.next_number,
      usedCount: r.used, cancelledCount: r.cancelled, legacyCount: r.legacy,
    };
  }

  /** Moves the series start; the service checks it stays above the legacy-imported numbers. */
  async setStartNumber(client: PoolClient, year: number, startNumber: number, userId: number): Promise<void> {
    await client.query(
      `UPDATE registry_years
       SET start_number = $2, next_number = $2, start_confirmed_at = NOW(), start_confirmed_by = $3
       WHERE year = $1`,
      [year, startNumber, userId]
    );
  }

  /** Same name resolution as the entry DTOs: member full name, then display name, then email. */
  async userDisplayName(userId: number, db: Db = pool): Promise<string> {
    const { rows } = await db.query(
      `SELECT COALESCE(m.full_name, u.display_name, u.email) AS name
       FROM users u LEFT JOIN members m ON m.id = u.member_id WHERE u.id = $1`,
      [userId]
    );
    return rows[0]?.name ?? '';
  }

  /** Locks the year row (same lock `allocate` takes); returns null when the year has no row. */
  async lockYear(client: PoolClient, year: number): Promise<{ closed: boolean } | null> {
    const { rows } = await client.query(
      'SELECT closed_at FROM registry_years WHERE year = $1 FOR UPDATE',
      [year]
    );
    return rows[0] ? { closed: rows[0].closed_at !== null } : null;
  }

  async maxLegacyNumber(year: number, db: Db = pool): Promise<number> {
    const { rows } = await db.query(
      'SELECT COALESCE(MAX(number), 0)::int AS max FROM registry_entries WHERE year = $1 AND is_legacy_import',
      [year]
    );
    return rows[0].max;
  }

  async countNonLegacy(year: number, db: Db = pool): Promise<number> {
    const { rows } = await db.query(
      'SELECT COUNT(*)::int AS n FROM registry_entries WHERE year = $1 AND NOT is_legacy_import',
      [year]
    );
    return rows[0].n;
  }
}
