import { withAuditActor } from '../audit/actor';
import { CommitteeRoleRepository, CommitteeRoleRow } from '../repositories/CommitteeRoleRepository';
import { NotFoundError, ValidationError } from '../utils/errors';
import { slugify } from '../utils/slug';

export interface CommitteeRoleDto {
  key: string;
  label: string;
  sortOrder: number;
  memberCount: number;
}

export interface CommitteeRoleInput {
  label: string;
  sortOrder?: number;
}

const MAX_LABEL = 255;
const MAX_KEY = 50;
const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';
const DUPLICATE_LABEL = 'Există deja un rol cu acest nume';

export function toCommitteeRoleDto(row: CommitteeRoleRow): CommitteeRoleDto {
  return { key: row.key, label: row.label, sortOrder: row.sort_order, memberCount: row.member_count };
}

const inUseMessage = (label: string, count: number) =>
  `Rolul «${label}» este folosit de ${count} ${count === 1 ? 'membru' : 'membri'} din comitete. Schimbați-le mai întâi rolul`;

/** The key of a new role: the label without accents or symbols; a number is appended while it is taken. */
export function keyFromLabel(label: string, taken: (key: string) => Promise<boolean>): Promise<string> {
  const base = slugify(label).slice(0, MAX_KEY - 4).replace(/-+$/, '') || 'rol';
  const next = async (n: number): Promise<string> => {
    const key = n === 1 ? base : `${base}-${n}`;
    return (await taken(key)) ? next(n + 1) : key;
  };
  return next(1);
}

/**
 * The roles a committee member can hold. A role gives no access to anything, so managing the list
 * needs only the settings permission (checked on the route). Renaming changes the label, never the key.
 */
export class CommitteeRoleService {
  constructor(private repository = new CommitteeRoleRepository()) {}

  async list(): Promise<CommitteeRoleDto[]> {
    return (await this.repository.list()).map(toCommitteeRoleDto);
  }

  async create(input: CommitteeRoleInput, userId: number): Promise<CommitteeRoleDto> {
    const label = validLabel(input.label);
    await this.assertLabelFree(label, null);
    const key = await keyFromLabel(label, k => this.repository.keyExists(k));
    const sortOrder = input.sortOrder ?? await this.repository.nextSortOrder();
    try {
      return toCommitteeRoleDto(await withAuditActor({ userId }, client =>
        this.repository.create(key, label, sortOrder, client)));
    } catch (error) {
      throw translate(error);
    }
  }

  async update(key: string, input: CommitteeRoleInput, userId: number): Promise<CommitteeRoleDto> {
    const current = await this.repository.findByKey(key);
    if (!current) throw new NotFoundError('Rolul nu a fost găsit');
    const label = validLabel(input.label);
    await this.assertLabelFree(label, key);
    try {
      const updated = await withAuditActor({ userId }, client =>
        this.repository.update(key, label, input.sortOrder ?? current.sort_order, client));
      return toCommitteeRoleDto(updated!);
    } catch (error) {
      throw translate(error);
    }
  }

  async delete(key: string, userId: number): Promise<void> {
    const role = await this.repository.findByKey(key);
    if (!role) throw new NotFoundError('Rolul nu a fost găsit');
    if (role.member_count > 0) throw new ValidationError(inUseMessage(role.label, role.member_count));
    try {
      await withAuditActor({ userId }, client => this.repository.delete(key, client));
    } catch (error) {
      throw translate(error, role);
    }
  }

  private async assertLabelFree(label: string, exceptKey: string | null): Promise<void> {
    const same = await this.repository.findByLabelIgnoringCase(label);
    if (same && same.key !== exceptKey) throw new ValidationError(DUPLICATE_LABEL);
  }
}

function validLabel(raw: unknown): string {
  const label = String(raw ?? '').trim();
  if (!label) throw new ValidationError('Numele rolului este obligatoriu');
  if (label.length > MAX_LABEL) throw new ValidationError(`Numele rolului are cel mult ${MAX_LABEL} de caractere`);
  return label;
}

/** A race the early checks could not see: the database still has the last word */
function translate(error: unknown, role?: CommitteeRoleRow): unknown {
  const code = (error as { code?: string }).code;
  if (code === UNIQUE_VIOLATION) return new ValidationError(DUPLICATE_LABEL);
  if (code === FOREIGN_KEY_VIOLATION && role) return new ValidationError(inUseMessage(role?.label ?? 'acesta', Math.max(role?.member_count ?? 0, 1)));
  return error;
}
