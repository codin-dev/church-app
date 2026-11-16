import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { insertMember } from '../../test/pgFixtures';
import { MemberRepository } from '../MemberRepository';
import { MemberService } from '../../services/MemberService';
import { ReportService } from '../../services/ReportService';
import { readFileSync, unlinkSync } from 'fs';

const pg = new ThrowawayPostgres();
let db: Client;
let ana: number, dan: number, ion: number, visit: number, builtIn: number;
const page = { page: 1, limit: 50, sortBy: 'full_name', sortOrder: 'ASC' as const };

describe.skipIf(!binDir)('members list by tags', () => {
  beforeAll(async () => {
    await pg.start('088');
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
    [ana, dan, ion] = [await insertMember(db, 'Ana'), await insertMember(db, 'Dan'), await insertMember(db, 'Ion')];
    builtIn = (await db.query(`SELECT id FROM member_tags WHERE system_key = 'needs_update'`)).rows[0].id;
    visit = (await db.query(`INSERT INTO member_tags (name, name_key) VALUES ('Vizită', 'vizita') RETURNING id`)).rows[0].id;
    await db.query('INSERT INTO member_tag_assignments (member_id, tag_id) VALUES ($1, $3), ($2, $4), ($2, $3)', [ana, dan, builtIn, visit]);
  }, 120000);
  afterAll(() => pg.stop());

  it('keeps members that have any of the tags', async () => {
    const repo = new MemberRepository();
    const ids = async (tagIds: number[]) => (await repo.findAll({ tagIds }, page)).members.map(m => m.id);
    expect(await ids([visit])).toEqual([dan]);
    expect(await ids([visit, builtIn])).toEqual([ana, dan]);
    expect((await repo.findAll({ tagIds: [visit] }, page)).total).toBe(1);
    expect((await repo.findAll({}, page)).members.map(m => m.id)).toEqual([ana, dan, ion]);
  });

  it('gives each listed member their tags', async () => {
    const { members } = await new MemberService().getMembers({}, 1, 50);
    const tagsOf = (id: number) => (members.find(m => m.id === id) as { tags?: unknown }).tags;
    expect(tagsOf(dan)).toEqual([{ id: builtIn, name: 'Necesită actualizare' }, { id: visit, name: 'Vizită' }]);
    expect(tagsOf(ion)).toEqual([]);
  });

  it('exports only the tagged members, with a column of their tags', async () => {
    const file = await new ReportService().generateEnhancedMemberExport({ tagIds: [visit] }, 'csv');
    const lines = readFileSync(file, 'utf8').replace(/^﻿/, '').trim().split(/\r?\n/);
    unlinkSync(file);
    expect(lines).toHaveLength(2);
    expect(lines[0].split(',').slice(-1)[0]).toBe('Etichete');
    expect(lines[1]).toContain('Necesită actualizare, Vizită');
  });

  it('leaves tags out of a single member read (the Profil uses it)', async () => {
    const member = await new MemberRepository().findById(ana);
    expect(member).not.toHaveProperty('tags');
  });
});
