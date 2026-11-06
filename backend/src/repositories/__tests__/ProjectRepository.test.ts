import { beforeEach, describe, expect, it, vi } from 'vitest';

const { clientQuery, poolQuery } = vi.hoisted(() => ({ clientQuery: vi.fn(), poolQuery: vi.fn() }));
vi.mock('../../config/database', () => ({
  pool: { query: poolQuery, connect: async () => ({ query: clientQuery, release: () => {} }) },
}));

import { ProjectRepository } from '../ProjectRepository';
import type { StageInput } from '../../types/projects';

const STAGE: StageInput = {
  title: 'Grupurile sanitare', description: null, targetMode: 'fixed', targetAmount: 60000,
  autoThresholds: false, displayStyle: 'bar', brickValue: null, status: 'active', isPublic: true,
  completedAt: null, thresholds: [],
};

const columnsOf = (sql: string) => sql.match(/\(([^)]*)\)\s*VALUES/)![1].split(',').length;
const placeholdersOf = (sql: string) => new Set(sql.match(/\$\d+/g)).size;

describe('ProjectRepository.createStage', () => {
  beforeEach(() => {
    clientQuery.mockReset().mockResolvedValue({ rows: [{ id: 9 }] });
    poolQuery.mockReset().mockResolvedValue({ rows: [] });
  });

  it('inserts one value per column and passes exactly the params it references', async () => {
    await new ProjectRepository().createStage(3, STAGE);
    const [sql, params] = clientQuery.mock.calls.find(([q]) => String(q).includes('INSERT INTO project_stages'))!;
    // VALUES = $1 (project_id), the position subquery, then one placeholder per remaining column
    expect(placeholdersOf(sql)).toBe(columnsOf(sql) - 1);
    expect(params).toHaveLength(placeholdersOf(sql));
  });
});
