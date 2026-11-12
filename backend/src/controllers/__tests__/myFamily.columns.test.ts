import type { Client } from 'pg';
import type { Response } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { FamilyController } from '../FamilyController';
import type { AuthenticatedRequest } from '../../types';

const pg = new ThrowawayPostgres();
let db: Client;

/** Calls GET /families/my-family as the given account and returns what it sends */
function myFamily(userId: number): Promise<{ members: Record<string, unknown>[] }> {
  return new Promise((resolve, reject) => {
    const res = { json: (body: { data: { members: Record<string, unknown>[] } }) => resolve(body.data) } as unknown as Response;
    const req = { user: { id: userId, roles: [], permissions: [] } } as unknown as AuthenticatedRequest;
    new FamilyController().getMyFamily(req, res, reject);
  });
}

describe.skipIf(!binDir)('GET /families/my-family', () => {
  beforeAll(async () => { await pg.start('999'); }, 180000);
  afterAll(async () => { await pg.stop(); });

  it('shows relatives without the church\'s internal notes about them', async () => {
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
    const member = async (first: string) => (await db.query(
      `INSERT INTO members (first_name, last_name, full_name, birth_date, gender, is_registered_member, notes,
         reason_for_leaving, left_notes, transfer_to_church)
       VALUES ($1::text, 'Test', $1::text || ' Test', '1980-01-01', 'M', true, 'internal note', 'internal reason',
         'internal left note', 'Alta Biserica') RETURNING id`, [first])).rows[0].id as number;
    const parent = await member('Ion');
    const child = await member('Maria');
    const family = (await db.query(`INSERT INTO families (family_name) VALUES ('Test') RETURNING id`)).rows[0].id;
    await db.query(
      `INSERT INTO family_relationships (family_id, member_id, relationship_type, related_member_id)
       VALUES ($1, $2, 'parent', $3), ($1, $3, 'child', $2)`, [family, parent, child]);
    const account = (await db.query(
      `INSERT INTO users (email, password, is_active, member_id) VALUES ('ion@example.test', 'x', true, $1) RETURNING id`,
      [parent])).rows[0].id;

    const { members } = await myFamily(account);
    expect(members.map(m => m.first_name).sort()).toEqual(['Ion', 'Maria']);
    for (const m of members) {
      for (const column of ['notes', 'reason_for_leaving', 'left_notes', 'transfer_to_church']) {
        expect(m, column).not.toHaveProperty(column);
      }
      expect(m).toHaveProperty('birth_date');
    }
  });
});
