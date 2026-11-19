import { readFileSync } from 'fs';
import { join } from 'path';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIGRATIONS, ThrowawayPostgres, binDir } from '../test/throwawayPostgres';
import { insertMember, insertUser } from '../test/pgFixtures';

const MIGRATION_090 = readFileSync(join(MIGRATIONS, '090_drop_old_songs.sql'), 'utf8');
const pg = new ThrowawayPostgres();
const SONG_TABLES = ['service_playlist_songs', 'service_playlists', 'songs', 'song_categories'];

/** Invented songs, a playlist, chat history and singing groups, as a database at 089 holds them */
async function seed(db: Client): Promise<{ memberId: number; groupId: number; scheduleId: number }> {
  const memberId = await insertMember(db, 'Ana');
  const userId = await insertUser(db, 'ana@example.com', memberId);
  const category = (await db.query(`INSERT INTO song_categories (name) VALUES ('Categorie exemplu') RETURNING id`)).rows[0].id;
  const song = (await db.query(
    `INSERT INTO songs (title, category_id, chordpro_source) VALUES ('Cântec exemplu', $1, '{title: Cântec exemplu}') RETURNING id`,
    [category])).rows[0].id;
  await db.query(`UPDATE songs SET original_key = 'G' WHERE id = $1`, [song]);
  const playlist = (await db.query(
    `INSERT INTO service_playlists (name, service_date, created_by) VALUES ('Serviciu exemplu', '2026-01-04', $1) RETURNING id`,
    [userId])).rows[0].id;
  await db.query(
    `INSERT INTO service_playlist_songs (playlist_id, song_id, order_index, added_by) VALUES ($1, $2, 0, $3)`, [playlist, song, userId]);

  const groupId = (await db.query(`INSERT INTO singing_groups (name) VALUES ('Grupul exemplu') RETURNING id`)).rows[0].id;
  await db.query(`INSERT INTO singing_group_members (singing_group_id, member_id, voice_type) VALUES ($1, $2, 'lead')`, [groupId, memberId]);
  const scheduleId = (await db.query(
    `INSERT INTO singing_group_schedules (title, start_date, end_date) VALUES ('Program exemplu', '2026-01-01', '2026-01-31') RETURNING id`)).rows[0].id;
  await db.query(
    `INSERT INTO singing_group_slots (schedule_id, slot_date, service_label, singing_group_id) VALUES ($1, '2026-01-04', 'Dimineata', $2)`,
    [scheduleId, groupId]);

  for (const module of ['songs-listing', 'songs-view', 'songs-edit', 'schedules']) {
    await db.query(`INSERT INTO ai_chat_messages (module, context_id, role, content) VALUES ($1, '1', 'user', 'Salut')`, [module]);
  }
  await db.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('new_record_days_members', '30') ON CONFLICT DO NOTHING`);
  await db.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('new_record_days_songs', '7') ON CONFLICT DO NOTHING`);
  return { memberId, groupId, scheduleId };
}

const count = async (db: Client, sql: string, params: unknown[] = []) => Number((await db.query(sql, params)).rows[0].n);

describe.skipIf(!binDir)('migration 090_drop_old_songs', () => {
  beforeAll(() => pg.start('090'), 120000);
  afterAll(() => pg.stop());

  it('drops the four songs tables and their audit rows, and keeps everything else', async () => {
    const { db } = await pg.freshDb();
    const { memberId, groupId, scheduleId } = await seed(db);
    const auditBefore = await count(db, `SELECT COUNT(*) AS n FROM audit_log WHERE entity_type NOT IN ('song', 'song_category')`);
    expect(await count(db, `SELECT COUNT(*) AS n FROM audit_log WHERE entity_type IN ('song', 'song_category')`)).toBeGreaterThan(0);
    expect(auditBefore).toBeGreaterThan(0);

    await db.query(MIGRATION_090);

    const tables = await db.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = ANY($1)`, [SONG_TABLES]);
    expect(tables.rows).toEqual([]);
    expect(await count(db, `SELECT COUNT(*) AS n FROM audit_log WHERE entity_type IN ('song', 'song_category')`)).toBe(0);
    expect(await count(db, `SELECT COUNT(*) AS n FROM audit_log WHERE entity_type NOT IN ('song', 'song_category')`)).toBe(auditBefore);
    expect(await count(db, `SELECT COUNT(*) AS n FROM audit_log WHERE subject_member_id = $1`, [memberId])).toBeGreaterThan(0);

    const chats = await db.query(`SELECT module FROM ai_chat_messages ORDER BY module`);
    expect(chats.rows.map(r => r.module)).toEqual(['schedules']);
    const settings = await db.query(`SELECT setting_key FROM church_settings WHERE setting_key LIKE 'new_record_days_%' ORDER BY setting_key`);
    expect(settings.rows.map(r => r.setting_key)).not.toContain('new_record_days_songs');
    expect(settings.rows.map(r => r.setting_key)).toContain('new_record_days_members');

    expect(await count(db, `SELECT COUNT(*) AS n FROM singing_groups WHERE id = $1`, [groupId])).toBe(1);
    expect(await count(db, `SELECT COUNT(*) AS n FROM singing_group_members WHERE singing_group_id = $1`, [groupId])).toBe(1);
    expect(await count(db, `SELECT COUNT(*) AS n FROM singing_group_schedules WHERE id = $1`, [scheduleId])).toBe(1);
    expect(await count(db, `SELECT COUNT(*) AS n FROM singing_group_slots WHERE schedule_id = $1`, [scheduleId])).toBe(1);

    const functions = await db.query(`SELECT proname FROM pg_proc WHERE proname IN ('get_song_chords', 'validate_chord')`);
    expect(functions.rows).toEqual([]);
  });

  it('keeps the audit log append-only afterwards', async () => {
    const { db } = await pg.freshDb();
    await seed(db);
    await db.query(MIGRATION_090);
    await expect(db.query(`DELETE FROM audit_log`)).rejects.toThrow(/audit_log nu poate fi modificat/);
  });

  it('can run twice', async () => {
    const { db } = await pg.freshDb();
    await seed(db);
    await db.query(MIGRATION_090);
    await db.query(MIGRATION_090);
    const tables = await db.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = ANY($1)`, [SONG_TABLES]);
    expect(tables.rows).toEqual([]);
  });

  it('runs on a database that never had songs', async () => {
    const { db } = await pg.freshDb();
    await db.query(MIGRATION_090);
    expect(await count(db, `SELECT COUNT(*) AS n FROM pg_tables WHERE schemaname = 'public' AND tablename = 'songs'`)).toBe(0);
  });
});
