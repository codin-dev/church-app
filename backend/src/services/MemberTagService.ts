import type { PoolClient } from 'pg';
import { pool } from '../config/database';
import { AuditActor, withAuditActor } from '../audit/actor';
import { MemberTagRepository, MemberTagRow } from '../repositories/MemberTagRepository';
import { NotFoundError, ValidationError } from '../utils/errors';
import { normalizeForSearch } from '../utils/stringUtils';

/**
 * Church-wide tags on members, an internal tool for the people who handle member records.
 * Never returned by member-facing or public endpoints. See docs/superpowers/specs/2026-11-16-member-tags-design.md.
 */
export interface MemberTag {
  id: number;
  name: string;
  systemKey: string | null;
  memberCount: number;
}

export interface TagRef {
  id: number;
  name: string;
}

/** Tags the app ships and relies on */
export type SystemTagKey = 'needs_update';

const MAX_NAME = 60;

const toTag = (row: MemberTagRow): MemberTag => ({
  id: row.id, name: row.name, systemKey: row.system_key, memberCount: row.member_count,
});

/** Lower case, diacritics and repeated spaces folded: «Necesită  ACTUALIZARE» and «necesita actualizare» are one name. */
export function tagNameKey(name: string): string {
  return normalizeForSearch(name).replace(/\s+/g, ' ').trim();
}

export class MemberTagService {
  private repository = new MemberTagRepository();

  async list(): Promise<MemberTag[]> {
    return (await this.repository.list()).map(toTag);
  }

  async create(name: string, actor: AuditActor): Promise<MemberTag> {
    const clean = this.validName(name);
    await this.refuseDuplicate(clean, null);
    const id = await this.duplicateAsMessage(clean,
      () => withAuditActor(actor, client => this.repository.create(clean, tagNameKey(clean), actor.userId, client)));
    return toTag((await this.repository.findById(id))!);
  }

  async rename(id: number, name: string, actor: AuditActor): Promise<MemberTag> {
    await this.existing(id);
    const clean = this.validName(name);
    await this.refuseDuplicate(clean, id);
    await this.duplicateAsMessage(clean,
      () => withAuditActor(actor, client => this.repository.rename(id, clean, tagNameKey(clean), client)));
    return toTag((await this.repository.findById(id))!);
  }

  async remove(id: number, actor: AuditActor): Promise<{ removedFrom: number }> {
    const tag = await this.existing(id);
    if (tag.system_key) {
      throw new ValidationError(`Eticheta „${tag.name}” vine cu aplicația și nu poate fi ștearsă. O puteți redenumi.`);
    }
    const removedFrom = await withAuditActor(actor, client => this.repository.delete(id, client));
    return { removedFrom };
  }

  /** Makes the member's tags exactly `tagIds`, writing only what changes (each change goes into the history). */
  async setMemberTags(memberId: number, tagIds: number[], actor: AuditActor): Promise<TagRef[]> {
    const wanted = [...new Set(tagIds)];
    await this.existingMember(memberId);
    if (wanted.length > 0 && (await this.repository.countExisting(wanted)) !== wanted.length) {
      throw new ValidationError('Etichetă inexistentă');
    }
    await withAuditActor(actor, async client => {
      const current = await this.repository.tagIdsOf(memberId, client);
      await this.repository.unassign(memberId, current.filter(id => !wanted.includes(id)), client);
      await this.repository.assign(memberId, wanted.filter(id => !current.includes(id)), actor.userId, client);
    });
    return this.tagsOfMember(memberId);
  }

  /**
   * Puts a built-in tag on the member, unless it is already there. Given `client`, it writes in that
   * transaction (whose audit actor is already set), so the tag shares a history entry with the caller's writes.
   */
  async addSystemTag(memberId: number, systemKey: SystemTagKey, actor: AuditActor, client?: PoolClient): Promise<void> {
    const tag = await this.repository.findBySystemKey(systemKey);
    if (!tag) throw new NotFoundError(`Eticheta de sistem ${systemKey} lipsește`);
    if (client) return this.repository.assign(memberId, [tag.id], actor.userId, client);
    await withAuditActor(actor, db => this.repository.assign(memberId, [tag.id], actor.userId, db));
  }

  async tagsOfMember(memberId: number): Promise<TagRef[]> {
    return (await this.tagsForMembers([memberId])).get(memberId) ?? [];
  }

  /** Members without tags are left out of the map */
  async tagsForMembers(memberIds: number[]): Promise<Map<number, TagRef[]>> {
    const byMember = new Map<number, TagRef[]>();
    for (const row of await this.repository.tagsOfMembers(memberIds)) {
      byMember.set(row.member_id, [...(byMember.get(row.member_id) ?? []), { id: row.id, name: row.name }]);
    }
    return byMember;
  }

  private validName(name: string): string {
    const clean = String(name ?? '').replace(/\s+/g, ' ').trim();
    if (clean.length < 1 || clean.length > MAX_NAME) {
      throw new ValidationError(`Numele etichetei trebuie să aibă între 1 și ${MAX_NAME} de caractere`);
    }
    return clean;
  }

  private async refuseDuplicate(name: string, exceptId: number | null): Promise<void> {
    const same = await this.repository.findByNameKey(tagNameKey(name));
    if (same && same.id !== exceptId) throw new ValidationError(`Există deja eticheta „${same.name}”`);
  }

  /** Someone else saved the same name between the check and the write: the unique index refuses it, say so in words. */
  private async duplicateAsMessage<T>(name: string, write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if ((error as { code?: string }).code !== '23505') throw error;
      await this.refuseDuplicate(name, null);
      throw error;
    }
  }

  private async existing(id: number): Promise<MemberTagRow> {
    const tag = await this.repository.findById(id);
    if (!tag) throw new NotFoundError('Eticheta nu există');
    return tag;
  }

  private async existingMember(memberId: number): Promise<void> {
    const result = await pool.query('SELECT 1 FROM members WHERE id = $1 AND deleted = false', [memberId]);
    if (result.rowCount === 0) throw new NotFoundError('Membrul nu există');
  }
}
