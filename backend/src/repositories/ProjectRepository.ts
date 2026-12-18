import type { PoolClient } from 'pg';
import { pool } from '../config/database';
import {
  ProjectInput, ProjectRow, StageInput, StageWithThresholds, ThresholdRow,
} from '../types/projects';

/* eslint-disable @typescript-eslint/no-explicit-any */
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));

const PROJECT_COLS = `id, title, slug, description, visibility, status, contribution_info,
  created_by, created_at, updated_at`;
const STAGE_COLS = `id, project_id, position, title, description, target_mode, target_amount,
  auto_thresholds, display_style, brick_value, status, is_public,
  to_char(completed_at, 'YYYY-MM-DD') AS completed_at, created_at, updated_at`;

const mapProject = (r: any): ProjectRow => ({
  id: r.id,
  title: r.title,
  slug: r.slug,
  description: r.description,
  visibility: r.visibility,
  status: r.status,
  contributionInfo: r.contribution_info,
  createdBy: r.created_by,
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
});

const mapStage = (r: any, thresholds: ThresholdRow[] = []): StageWithThresholds => ({
  id: r.id,
  projectId: r.project_id,
  position: r.position,
  title: r.title,
  description: r.description,
  targetMode: r.target_mode,
  targetAmount: num(r.target_amount),
  autoThresholds: r.auto_thresholds,
  displayStyle: r.display_style,
  brickValue: num(r.brick_value),
  status: r.status,
  isPublic: r.is_public,
  completedAt: r.completed_at,
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
  thresholds,
});

const mapThreshold = (r: any): ThresholdRow => ({
  id: r.id, stageId: r.stage_id, amount: Number(r.amount), label: r.label,
});

const PROJECT_FIELDS: Record<string, string> = {
  title: 'title', slug: 'slug', description: 'description', visibility: 'visibility',
  status: 'status', contributionInfo: 'contribution_info',
};

const stageValues = (d: StageInput): unknown[] => [
  d.title, d.description, d.targetMode, d.targetAmount, d.autoThresholds, d.displayStyle,
  d.brickValue, d.status, d.isPublic, d.completedAt,
];

export class ProjectRepository {
  async findAll(): Promise<ProjectRow[]> {
    const r = await pool.query(`SELECT ${PROJECT_COLS} FROM projects ORDER BY created_at DESC, id DESC`);
    return r.rows.map(mapProject);
  }

  async findById(id: number): Promise<ProjectRow | null> {
    const r = await pool.query(`SELECT ${PROJECT_COLS} FROM projects WHERE id = $1`, [id]);
    return r.rows[0] ? mapProject(r.rows[0]) : null;
  }

  async findBySlug(slug: string): Promise<ProjectRow | null> {
    const r = await pool.query(`SELECT ${PROJECT_COLS} FROM projects WHERE slug = $1`, [slug]);
    return r.rows[0] ? mapProject(r.rows[0]) : null;
  }

  async slugExists(slug: string, exceptId?: number): Promise<boolean> {
    const r = exceptId === undefined
      ? await pool.query('SELECT 1 FROM projects WHERE slug = $1', [slug])
      : await pool.query('SELECT 1 FROM projects WHERE slug = $1 AND id <> $2', [slug, exceptId]);
    return r.rows.length > 0;
  }

  async create(data: ProjectInput & { slug: string; createdBy: number }): Promise<ProjectRow> {
    const r = await pool.query(
      `INSERT INTO projects (title, slug, description, visibility, status, contribution_info, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${PROJECT_COLS}`,
      [data.title, data.slug, data.description, data.visibility, data.status,
        data.contributionInfo, data.createdBy]
    );
    return mapProject(r.rows[0]);
  }

  async update(id: number, data: Partial<ProjectInput>): Promise<ProjectRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [key, column] of Object.entries(PROJECT_FIELDS)) {
      const value = (data as Record<string, unknown>)[key];
      if (value !== undefined) {
        params.push(value);
        sets.push(`${column} = $${params.length}`);
      }
    }
    params.push(id);
    const r = await pool.query(
      `UPDATE projects SET ${[...sets, 'updated_at = NOW()'].join(', ')}
       WHERE id = $${params.length} RETURNING ${PROJECT_COLS}`,
      params
    );
    return r.rows[0] ? mapProject(r.rows[0]) : null;
  }

  async delete(id: number): Promise<void> {
    await pool.query('DELETE FROM projects WHERE id = $1', [id]);
  }

  async listStages(projectId: number): Promise<StageWithThresholds[]> {
    const stages = await pool.query(
      `SELECT ${STAGE_COLS} FROM project_stages WHERE project_id = $1 ORDER BY position, id`,
      [projectId]
    );
    if (stages.rows.length === 0) return [];
    const ids = stages.rows.map((s: any) => s.id);
    const th = await pool.query(
      `SELECT id, stage_id, amount, label FROM project_stage_thresholds
       WHERE stage_id = ANY($1::int[]) ORDER BY amount`,
      [ids]
    );
    return stages.rows.map((s: any) =>
      mapStage(s, th.rows.filter((t: any) => t.stage_id === s.id).map(mapThreshold)));
  }

  async findStage(projectId: number, stageId: number): Promise<StageWithThresholds | null> {
    const r = await pool.query(
      `SELECT ${STAGE_COLS} FROM project_stages WHERE project_id = $1 AND id = $2`,
      [projectId, stageId]
    );
    if (!r.rows[0]) return null;
    const th = await pool.query(
      'SELECT id, stage_id, amount, label FROM project_stage_thresholds WHERE stage_id = $1 ORDER BY amount',
      [stageId]
    );
    return mapStage(r.rows[0], th.rows.map(mapThreshold));
  }

  private async replaceThresholds(client: PoolClient, stageId: number, d: StageInput): Promise<void> {
    await client.query('DELETE FROM project_stage_thresholds WHERE stage_id = $1', [stageId]);
    for (const t of d.thresholds) {
      await client.query(
        'INSERT INTO project_stage_thresholds (stage_id, amount, label) VALUES ($1, $2, $3)',
        [stageId, t.amount, t.label]
      );
    }
  }

  private async inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async createStage(projectId: number, d: StageInput): Promise<StageWithThresholds> {
    const stageId = await this.inTransaction(async (client) => {
      const r = await client.query(
        `INSERT INTO project_stages (project_id, position, title, description, target_mode,
           target_amount, auto_thresholds, display_style, brick_value, status, is_public, completed_at)
         VALUES ($1, (SELECT COALESCE(MAX(position), 0) + 1 FROM project_stages WHERE project_id = $1),
           $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
        [projectId, ...stageValues(d)]
      );
      await this.replaceThresholds(client, r.rows[0].id, d);
      return r.rows[0].id as number;
    });
    return (await this.findStage(projectId, stageId))!;
  }

  async updateStage(stageId: number, d: StageInput, replaceThresholds = true): Promise<void> {
    await this.inTransaction(async (client) => {
      await client.query(
        `UPDATE project_stages SET title = $1, description = $2, target_mode = $3, target_amount = $4,
           auto_thresholds = $5, display_style = $6, brick_value = $7, status = $8, is_public = $9,
           completed_at = $10, updated_at = NOW() WHERE id = $11`,
        [...stageValues(d), stageId]
      );
      if (replaceThresholds) await this.replaceThresholds(client, stageId, d);
    });
  }

  async deleteStage(stageId: number): Promise<void> {
    await pool.query('DELETE FROM project_stages WHERE id = $1', [stageId]);
  }

  async reorderStages(projectId: number, stageIds: number[]): Promise<void> {
    await pool.query(
      `UPDATE project_stages AS stage
       SET position = requested.ordinality::integer, updated_at = NOW()
       FROM unnest($1::integer[]) WITH ORDINALITY AS requested(id, ordinality)
       WHERE stage.id = requested.id AND stage.project_id = $2`,
      [stageIds, projectId]
    );
  }

  /**
   * Counts every contribution row, soft-deleted ones included: a hard delete of the project or
   * stage would cascade them away (project) or detach them (stage) and lose the audit trail.
   */
  async countContributions(projectId: number, stageId?: number): Promise<number> {
    const r = stageId === undefined
      ? await pool.query(
        'SELECT COUNT(*) AS count FROM project_contributions WHERE project_id = $1',
        [projectId])
      : await pool.query(
        `SELECT COUNT(*) AS count FROM project_contributions
         WHERE project_id = $1 AND stage_id = $2`,
        [projectId, stageId]);
    return Number(r.rows[0].count);
  }
}
