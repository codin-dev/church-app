import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { insertMember } from '../../test/pgFixtures';

const pg = new ThrowawayPostgres();
let db: Client;

describe.skipIf(!binDir)('member tag tables', () => {
  beforeAll(async () => {
    await pg.start('088');
    db = (await pg.freshDb()).db;
  }, 120000);
  afterAll(() => pg.stop());

  it('ships the built-in tag', async () => {
    const rows = (await db.query('SELECT name, name_key, system_key FROM member_tags')).rows;
    expect(rows).toEqual([{ name: 'Necesită actualizare', name_key: 'necesita actualizare', system_key: 'needs_update' }]);
  });

  it('records adding and removing a tag in the member history', async () => {
    const member = await insertMember(db, 'Ana');
    const tag = (await db.query(`SELECT id FROM member_tags WHERE system_key = 'needs_update'`)).rows[0].id;
    await db.query('INSERT INTO member_tag_assignments (member_id, tag_id) VALUES ($1, $2)', [member, tag]);
    await db.query('DELETE FROM member_tag_assignments WHERE member_id = $1', [member]);
    const rows = (await db.query(
      `SELECT entity_type, entity_id, action, changes FROM audit_log
       WHERE subject_member_id = $1 AND action LIKE 'tag_%' ORDER BY id`, [member])).rows;
    expect(rows).toEqual([
      { entity_type: 'member', entity_id: member, action: 'tag_added', changes: { tag: { from: null, to: 'Necesită actualizare' } } },
      { entity_type: 'member', entity_id: member, action: 'tag_removed', changes: { tag: { from: 'Necesită actualizare', to: null } } },
    ]);
  });
});
