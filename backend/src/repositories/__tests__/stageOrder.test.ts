import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { ProjectService } from '../../services/ProjectService';
import { ProjectRepository } from '../ProjectRepository';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: { query: (sql: string, values: unknown[]) => holder.pool!.query(sql, values) },
}));

describe.skipIf(!binDir)('project stage order in PostgreSQL', () => {
  const pg = new ThrowawayPostgres();
  beforeAll(() => pg.start('999'), 120000);
  afterAll(() => pg.stop());

  it('updates all positions in order and leaves other projects unchanged', async () => {
    const { db, pool } = await pg.freshDb();
    holder.pool = pool;
    await db.query("INSERT INTO projects (id, title, slug) VALUES (10,'A','a'), (20,'B','b')");
    await db.query(`INSERT INTO project_stages (id, project_id, title, position, target_mode)
      VALUES (1,10,'X',1,'open'), (2,10,'Y',2,'open'), (3,10,'Z',3,'open'), (4,20,'W',1,'open')`);
    const service = new ProjectService();
    const ordered = await service.reorderStages(10, [3, 1, 2]);
    expect(ordered.map(s => [s.id, s.position])).toEqual([[3, 1], [1, 2], [2, 3]]);
    for (const ids of [[3, 3, 2], [1, 2, 4], [1], { length: 1e9 }]) {
      await expect(service.reorderStages(10, ids as number[])).rejects.toMatchObject({ statusCode: 400 });
    }
    await new ProjectRepository().reorderStages(10, [3, 1, 2, 4]);
    expect((await db.query('SELECT id, position FROM project_stages ORDER BY id')).rows)
      .toEqual([{ id: 1, position: 2 }, { id: 2, position: 3 }, { id: 3, position: 1 }, { id: 4, position: 1 }]);
  });
});
