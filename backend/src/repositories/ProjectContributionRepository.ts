import { pool } from '../config/database';
import {
  AdminContributionDto, ContributionInput, ContributionListFilter, PublicContributionDto, PublicContributionFilter,
  StageTotals,
} from '../types/projects';

/* eslint-disable @typescript-eslint/no-explicit-any */
const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));

// "Number of contributions": one per individual gift, plus envelopes for collections.
const COUNT_EXPR = `COUNT(*) FILTER (WHERE kind = 'individual')
  + COALESCE(SUM(envelope_count) FILTER (WHERE kind = 'aggregate'), 0)
  + COUNT(*) FILTER (WHERE kind = 'aggregate' AND envelope_count IS NULL)`;

const SELECT_DTO = `SELECT c.id, c.project_id, c.stage_id, s.title AS stage_title, c.kind, c.amount,
    to_char(c.contributed_on, 'YYYY-MM-DD') AS contributed_on, c.member_id, m.full_name AS member_name,
    c.method, c.description, c.envelope_count, c.internal_note, c.created_at
  FROM project_contributions c
  LEFT JOIN project_stages s ON s.id = c.stage_id
  LEFT JOIN members m ON m.id = c.member_id`;

const mapDto = (r: any): AdminContributionDto => ({
  id: r.id,
  projectId: r.project_id,
  stageId: r.stage_id,
  stageTitle: r.stage_title ?? null,
  kind: r.kind,
  amount: Number(r.amount),
  contributedOn: r.contributed_on,
  memberId: r.member_id,
  memberName: r.member_name ?? null,
  method: r.method,
  description: r.description,
  envelopeCount: r.envelope_count,
  internalNote: r.internal_note,
  createdAt: iso(r.created_at),
});

const values = (d: ContributionInput): unknown[] => [
  d.stageId, d.kind, d.amount, d.contributedOn, d.memberId, d.method, d.description,
  d.envelopeCount, d.internalNote,
];

export class ProjectContributionRepository {
  async findById(projectId: number, id: number): Promise<AdminContributionDto | null> {
    const r = await pool.query(
      `${SELECT_DTO} WHERE c.project_id = $1 AND c.id = $2 AND c.deleted_at IS NULL`,
      [projectId, id]
    );
    return r.rows[0] ? mapDto(r.rows[0]) : null;
  }

  async memberExists(memberId: number): Promise<boolean> {
    const r = await pool.query('SELECT 1 FROM members WHERE id = $1', [memberId]);
    return r.rows.length > 0;
  }

  async create(projectId: number, d: ContributionInput, userId: number): Promise<AdminContributionDto> {
    const r = await pool.query(
      `INSERT INTO project_contributions (project_id, stage_id, kind, amount, contributed_on, member_id,
         method, description, envelope_count, internal_note, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11) RETURNING id`,
      [projectId, ...values(d), userId]
    );
    return (await this.findById(projectId, r.rows[0].id))!;
  }

  async update(id: number, d: ContributionInput, userId: number): Promise<void> {
    await pool.query(
      `UPDATE project_contributions SET stage_id = $1, kind = $2, amount = $3, contributed_on = $4,
         member_id = $5, method = $6, description = $7, envelope_count = $8, internal_note = $9,
         updated_by = $10, updated_at = NOW() WHERE id = $11 AND deleted_at IS NULL`,
      [...values(d), userId, id]
    );
  }

  async softDelete(id: number, userId: number): Promise<void> {
    await pool.query(
      `UPDATE project_contributions SET deleted_at = NOW(), deleted_by = $1, updated_at = NOW()
       WHERE id = $2 AND deleted_at IS NULL`,
      [userId, id]
    );
  }

  async list(projectId: number, f: ContributionListFilter): Promise<{ items: AdminContributionDto[]; total: number }> {
    const where = ['c.project_id = $1', 'c.deleted_at IS NULL'];
    const params: unknown[] = [projectId];
    const add = (sql: string, value: unknown) => { params.push(value); where.push(sql.replace('?', `$${params.length}`)); };
    if (f.stageId === 'none') where.push('c.stage_id IS NULL');
    else if (f.stageId !== undefined) add('c.stage_id = ?', f.stageId);
    if (f.kind) add('c.kind = ?', f.kind);
    if (f.from) add('c.contributed_on >= ?', f.from);
    if (f.to) add('c.contributed_on <= ?', f.to);
    const clause = where.join(' AND ');
    const count = await pool.query(
      `SELECT COUNT(*) AS count FROM project_contributions c WHERE ${clause}`, params
    );
    const rows = await pool.query(
      `${SELECT_DTO} WHERE ${clause} ORDER BY c.contributed_on DESC, c.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, f.limit, (f.page - 1) * f.limit]
    );
    return { items: rows.rows.map(mapDto), total: Number(count.rows[0].count) };
  }

  /** The public list: selects only the columns that may be shown without a login. */
  async listPublic(projectId: number, f: PublicContributionFilter): Promise<{ items: PublicContributionDto[]; total: number }> {
    const params: unknown[] = [projectId];
    let clause = 'project_id = $1 AND deleted_at IS NULL';
    if (f.stageId !== undefined) {
      params.push(f.stageId);
      clause += ` AND stage_id = $${params.length}`;
    }
    const count = await pool.query(`SELECT COUNT(*) AS count FROM project_contributions WHERE ${clause}`, params);
    const rows = await pool.query(
      `SELECT to_char(contributed_on, 'YYYY-MM-DD') AS contributed_on, kind, method, envelope_count, amount, stage_id
       FROM project_contributions WHERE ${clause}
       ORDER BY contributed_on DESC, id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, f.limit, (f.page - 1) * f.limit]
    );
    return {
      total: Number(count.rows[0]?.count ?? 0),
      items: rows.rows.map((r: any) => ({
        contributedOn: r.contributed_on, kind: r.kind, method: r.method ?? null, envelopeCount: r.envelope_count ?? null,
        amount: Number(r.amount), stageId: r.stage_id ?? null,
      })),
    };
  }

  async stageTotals(projectId: number): Promise<Map<number, StageTotals>> {
    const r = await pool.query(
      `SELECT stage_id, COALESCE(SUM(amount), 0) AS raised, (${COUNT_EXPR}) AS count,
         to_char(MAX(contributed_on), 'YYYY-MM-DD') AS last_on
       FROM project_contributions
       WHERE project_id = $1 AND stage_id IS NOT NULL AND deleted_at IS NULL
       GROUP BY stage_id`,
      [projectId]
    );
    return new Map(r.rows.map((row: any) => [
      row.stage_id, { raised: Number(row.raised), count: Number(row.count), lastOn: row.last_on ?? null },
    ]));
  }

  async projectTotals(projectId: number): Promise<{
    raised: number; count: number; raisedThisMonth: number; lastCreatedAt: string | null;
  }> {
    // "This month" is the church's month (Europe/Bucharest), not the database server's.
    const r = await pool.query(
      `SELECT COALESCE(SUM(amount), 0) AS raised, (${COUNT_EXPR}) AS count,
         COALESCE(SUM(amount) FILTER (WHERE date_trunc('month', contributed_on)
           = date_trunc('month', (now() AT TIME ZONE 'Europe/Bucharest')::date)), 0) AS raised_this_month,
         MAX(created_at) AS last_created_at
       FROM project_contributions WHERE project_id = $1 AND deleted_at IS NULL`,
      [projectId]
    );
    const row = r.rows[0] ?? {};
    return {
      raised: Number(row.raised ?? 0), count: Number(row.count ?? 0),
      raisedThisMonth: Number(row.raised_this_month ?? 0),
      lastCreatedAt: row.last_created_at ? iso(row.last_created_at) : null,
    };
  }

  async monthlyCumulative(stageId: number): Promise<{ month: string; cumulative: number }[]> {
    const r = await pool.query(
      `SELECT to_char(date_trunc('month', contributed_on), 'YYYY-MM') AS month, SUM(amount) AS sum
       FROM project_contributions WHERE stage_id = $1 AND deleted_at IS NULL
       GROUP BY 1 ORDER BY 1`,
      [stageId]
    );
    let running = 0;
    return r.rows.map((row: any) => {
      running = Math.round((running + Number(row.sum)) * 100) / 100;
      return { month: row.month, cumulative: running };
    });
  }

  async forMember(projectId: number, memberId: number): Promise<{
    total: number; items: { contributedOn: string; amount: number; stageId: number | null }[];
  }> {
    const r = await pool.query(
      `SELECT to_char(contributed_on, 'YYYY-MM-DD') AS contributed_on, amount, stage_id
       FROM project_contributions
       WHERE project_id = $1 AND member_id = $2 AND deleted_at IS NULL
       ORDER BY contributed_on DESC, id DESC`,
      [projectId, memberId]
    );
    const items = r.rows.map((row: any) => ({
      contributedOn: row.contributed_on, amount: Number(row.amount), stageId: row.stage_id,
    }));
    const total = Math.round(items.reduce((s: number, i: { amount: number }) => s + i.amount, 0) * 100) / 100;
    return { total, items };
  }
}
