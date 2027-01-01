import { readFileSync } from 'fs';
import { join } from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIGRATIONS, ThrowawayPostgres, binDir } from '../test/throwawayPostgres';
import { insertMember } from '../test/pgFixtures';

const pg = new ThrowawayPostgres();
describe.skipIf(!binDir)('singing team migration', () => {
  beforeAll(() => pg.start('102'), 120000);
  afterAll(() => pg.stop());

  it('preserves both roles for a singer listed twice', async () => {
    const { db } = await pg.freshDb();
    const a = await insertMember(db, 'Ana');
    const b = await insertMember(db, 'Dan');
    await db.query("INSERT INTO singing_groups(id,name) VALUES (1,'A'),(2,'B')");
    await db.query(`INSERT INTO singing_group_members(singing_group_id,member_id,voice_type,is_floating,service_restriction)
      VALUES (1,$1,'lead',false,null),(2,$1,'backup',false,null),(1,$2,'backup',true,'Seara')`, [a,b]);
    await db.query(readFileSync(join(MIGRATIONS,'102_singing_teams.sql'),'utf8'));
    expect((await db.query('SELECT member_id FROM singers WHERE lead AND backup')).rows).toEqual([{ member_id:a }]);
    expect((await db.query('SELECT service_restriction FROM singers WHERE member_id=$1',[b])).rows[0].service_restriction).toBe('Seara');
  });

  it('never converts or deletes existing schedules', async () => {
    const { db } = await pg.freshDb();
    await db.query("INSERT INTO singing_group_schedules(title,start_date,end_date) VALUES ('S','2027-01-03','2027-01-03')");
    await expect(db.query(readFileSync(join(MIGRATIONS,'102_singing_teams.sql'),'utf8'))).rejects.toThrow('Șterge programările');
    expect((await db.query('SELECT id FROM singing_group_schedules')).rowCount).toBe(1);
  });
});
