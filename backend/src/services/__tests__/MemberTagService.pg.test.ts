import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { insertMember, insertUser } from '../../test/pgFixtures';
import { MemberTagService } from '../MemberTagService';
import { MemberTagRepository } from '../../repositories/MemberTagRepository';
import { ValidationError } from '../../utils/errors';

const pg = new ThrowawayPostgres();
let db: Client;
let actor: { userId: number };
const service = new MemberTagService();

const tagHistory = async (memberId: number) => (await db.query(
  `SELECT action, actor_name, changes FROM audit_log WHERE subject_member_id = $1 AND action LIKE 'tag_%' ORDER BY id`,
  [memberId])).rows;

describe.skipIf(!binDir)('MemberTagService', () => {
  beforeAll(async () => { await pg.start('088'); }, 120000);
  beforeEach(async () => {
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
    actor = { userId: await insertUser(db, 'secretar@example.test', await insertMember(db, 'Secretar')) };
  });
  afterAll(() => pg.stop());

  it('creates a tag with a trimmed name', async () => {
    const tag = await service.create('  Vizită pastorală ', actor);
    expect(tag).toMatchObject({ name: 'Vizită pastorală', systemKey: null, memberCount: 0 });
  });

  it('refuses an empty or too long name', async () => {
    const message = 'Numele etichetei trebuie să aibă între 1 și 60 de caractere';
    await expect(service.create('   ', actor)).rejects.toThrow(new ValidationError(message));
    await expect(service.create('x'.repeat(61), actor)).rejects.toThrow(new ValidationError(message));
  });

  it('refuses a name that differs from an existing one only by case or diacritics', async () => {
    await expect(service.create('necesita ACTUALIZARE', actor))
      .rejects.toThrow(new ValidationError('Există deja eticheta „Necesită actualizare”'));
  });

  it('gives the duplicate message when another person created the same name a moment earlier', async () => {
    // The check runs before the other person's tag exists; the insert then meets it
    const check = vi.spyOn(MemberTagRepository.prototype, 'findByNameKey').mockResolvedValueOnce(null);
    await expect(service.create('Necesită actualizare', actor))
      .rejects.toThrow(new ValidationError('Există deja eticheta „Necesită actualizare”'));
    const other = await service.create('Vizită', actor);
    check.mockResolvedValueOnce(null);
    await expect(service.rename(other.id, 'necesita actualizare', actor))
      .rejects.toThrow(new ValidationError('Există deja eticheta „Necesită actualizare”'));
    check.mockRestore();
  });

  it('renames the built-in tag but not onto an existing name', async () => {
    const builtIn = (await service.list())[0];
    await service.create('Vizită', actor);
    expect((await service.rename(builtIn.id, 'De actualizat', actor)).name).toBe('De actualizat');
    await expect(service.rename(builtIn.id, 'vizita', actor)).rejects.toThrow(new ValidationError('Există deja eticheta „Vizită”'));
  });

  it('refuses to delete the built-in tag', async () => {
    const builtIn = (await service.list())[0];
    await expect(service.remove(builtIn.id, actor)).rejects.toThrow(
      new ValidationError('Eticheta „Necesită actualizare” vine cu aplicația și nu poate fi ștearsă. O puteți redenumi.'));
  });

  it('deletes a tag from every member and records it in each history under its name', async () => {
    const tag = await service.create('Vizită', actor);
    const ana = await insertMember(db, 'Ana');
    const dan = await insertMember(db, 'Dan');
    await service.setMemberTags(ana, [tag.id], actor);
    await service.setMemberTags(dan, [tag.id], actor);
    expect(await service.remove(tag.id, actor)).toEqual({ removedFrom: 2 });
    for (const member of [ana, dan]) {
      expect((await tagHistory(member)).slice(-1)[0]).toEqual({
        action: 'tag_removed', actor_name: 'Secretar Exemplu', changes: { tag: { from: 'Vizită', to: null } },
      });
    }
    expect((await service.list()).map(t => t.name)).toEqual(['Necesită actualizare']);
  });

  it('sets a member\'s tags, recording only the difference', async () => {
    const [a, b, c] = [await service.create('A', actor), await service.create('B', actor), await service.create('C', actor)];
    const ana = await insertMember(db, 'Ana');
    await service.setMemberTags(ana, [a.id, b.id], actor);
    expect(await service.setMemberTags(ana, [c.id, b.id], actor)).toEqual([{ id: b.id, name: 'B' }, { id: c.id, name: 'C' }]);
    expect((await tagHistory(ana)).map(r => [r.action, r.changes.tag.from ?? r.changes.tag.to])).toEqual([
      ['tag_added', 'A'], ['tag_added', 'B'], ['tag_removed', 'A'], ['tag_added', 'C'],
    ]);
    expect((await service.list()).find(t => t.id === b.id)?.memberCount).toBe(1);
  });

  it('refuses an unknown tag or a deleted member', async () => {
    const ana = await insertMember(db, 'Ana');
    await expect(service.setMemberTags(ana, [9999], actor)).rejects.toThrow(new ValidationError('Etichetă inexistentă'));
    await db.query('UPDATE members SET deleted = true WHERE id = $1', [ana]);
    await expect(service.setMemberTags(ana, [], actor)).rejects.toMatchObject({ statusCode: 404, message: 'Membrul nu există' });
  });

  it('puts the built-in tag once, however many times it is asked', async () => {
    const ana = await insertMember(db, 'Ana');
    await service.addSystemTag(ana, 'needs_update', actor);
    await service.addSystemTag(ana, 'needs_update', actor);
    expect((await service.tagsForMembers([ana])).get(ana)).toEqual([{ id: (await service.list())[0].id, name: 'Necesită actualizare' }]);
    expect(await tagHistory(ana)).toHaveLength(1);
  });

  it('reads the tags of several members at once, sorted by name', async () => {
    const [b, a] = [await service.create('B', actor), await service.create('A', actor)];
    const ana = await insertMember(db, 'Ana');
    const dan = await insertMember(db, 'Dan');
    await service.setMemberTags(ana, [b.id, a.id], actor);
    const tags = await service.tagsForMembers([ana, dan]);
    expect(tags.get(ana)).toEqual([{ id: a.id, name: 'A' }, { id: b.id, name: 'B' }]);
    expect(tags.get(dan)).toBeUndefined();
  });
});
