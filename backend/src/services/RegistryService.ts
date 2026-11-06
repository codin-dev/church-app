import type { PoolClient } from 'pg';
import { hasPermission } from '../access/checks';
import { inTransaction } from '../access/transaction';
import { setAuditActor } from '../audit/actor';
import { RegistryRepository } from '../repositories/RegistryRepository';
import type {
  RegistryDirection, RegistryEntryDto, RegistryListFilter, RegistryYearDto, RegistryYearSummary,
} from '../types/registry';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../utils/errors';
import { registryDateFor } from '../utils/registryDate';

const MANAGE_PERMISSION = 'manage_document_registry';
const CANCEL_PERMISSION = 'cancel_registry_numbers';
const SUBJECT_MAX = 500;
const COUNTERPARTY_MAX = 255;
const REASON_MAX = 500;

/**
 * "Registrul conține 312 numere, de la 1 la 312, dintre care 4 anulate. Închis la 05.01.2027 de Ana."
 * Counts only the registry's own numbers; certificates imported from before the registry are named apart.
 */
export function closingNote(summary: RegistryYearSummary, userName: string, now = new Date()): string {
  const [y, m, d] = registryDateFor(now).date.split('-');
  const last = summary.nextNumber - 1;
  const parts = [
    last >= summary.startNumber
      ? `Registrul conține ${summary.usedCount} numere, de la ${summary.startNumber} la ${last}, `
        + `dintre care ${summary.cancelledCount} anulate.`
      : 'Registrul nu conține numere.',
  ];
  if (summary.legacyCount > 0) {
    parts.push(`În plus, ${summary.legacyCount} numere de adeverințe date înainte de registru au fost preluate.`);
  }
  parts.push(`Închis la ${d}.${m}.${y}${userName ? ` de ${userName}` : ''}.`);
  return parts.join(' ');
}

/** `roles` lets the admin pass the permission check (see hasPermission). */
interface RegistryUser { id: number; roles: string[]; permissions: string[] }

export class RegistryService {
  private repo = new RegistryRepository();

  private canManage(user: RegistryUser): boolean {
    return hasPermission({ roles: user.roles, permissions: user.permissions }, MANAGE_PERMISSION);
  }

  private canCancel(user: RegistryUser): boolean {
    return hasPermission({ roles: user.roles, permissions: user.permissions }, CANCEL_PERMISSION);
  }

  private cleanText(subject: string, counterparty?: string | null) {
    const cleanSubject = (subject ?? '').trim();
    if (!cleanSubject) throw new ValidationError('Scrie pentru ce e numărul.');
    if (cleanSubject.length > SUBJECT_MAX) throw new ValidationError(`Subiectul poate avea cel mult ${SUBJECT_MAX} de caractere.`);
    const cleanCounterparty = (counterparty ?? '').trim() || null;
    if (cleanCounterparty && cleanCounterparty.length > COUNTERPARTY_MAX) {
      throw new ValidationError(`Partenerul poate avea cel mult ${COUNTERPARTY_MAX} de caractere.`);
    }
    return { subject: cleanSubject, counterparty: cleanCounterparty };
  }

  /**
   * Opens a transaction attributed to `user` in the audit log and locks the year row first,
   * so the year cannot be closed between the check and the write.
   */
  private inOpenYear<T>(user: RegistryUser, year: number, work: (client: PoolClient) => Promise<T>): Promise<T> {
    return inTransaction(async (client) => {
      await setAuditActor(client, { userId: user.id, source: 'registry' });
      const locked = await this.repo.lockYear(client, year);
      if (locked?.closed) throw new ConflictError(`Anul ${year} este închis.`);
      return work(client);
    });
  }

  private async loadEntry(id: number): Promise<RegistryEntryDto> {
    const entry = await this.repo.findById(id);
    if (!entry) throw new NotFoundError('Numărul nu a fost găsit.');
    return entry;
  }

  async takeNumber(
    user: RegistryUser,
    input: { direction: RegistryDirection; subject: string; counterparty?: string }
  ): Promise<RegistryEntryDto> {
    const text = this.cleanText(input.subject, input.counterparty);
    return inTransaction(async (client) => {
      await setAuditActor(client, { userId: user.id, source: 'registry' });
      return this.repo.allocate(client, { direction: input.direction, category: 'manual', ...text, createdBy: user.id });
    });
  }

  async updateText(
    user: RegistryUser, id: number, input: { subject: string; counterparty?: string | null }
  ): Promise<RegistryEntryDto> {
    const text = this.cleanText(input.subject, input.counterparty);
    const entry = await this.loadEntry(id);
    if (entry.category !== 'manual') throw new ValidationError('Se pot modifica doar numerele cerute manual.');
    if (entry.createdBy !== user.id && !this.canManage(user)) {
      throw new ForbiddenError('Poți modifica doar numerele cerute de tine.');
    }
    if (entry.cancelledAt) throw new ConflictError(`Numărul ${entry.number} este deja anulat.`);
    const updated = await this.inOpenYear(user, entry.year, (client) => this.repo.updateText(client, id, text));
    // Rows are never deleted: no row updated means it was cancelled meanwhile.
    if (!updated) throw new ConflictError(`Numărul ${entry.number} este deja anulat.`);
    return updated;
  }

  async cancel(user: RegistryUser, id: number, reason: string): Promise<RegistryEntryDto> {
    const cleanReason = (reason ?? '').trim();
    if (!cleanReason) throw new ValidationError('Scrie motivul anulării.');
    if (cleanReason.length > REASON_MAX) throw new ValidationError(`Motivul poate avea cel mult ${REASON_MAX} de caractere.`);
    // Only the cancel permission counts, even for numbers the user asked for themselves.
    if (!this.canCancel(user)) throw new ForbiddenError('Nu ai dreptul să anulezi numere.');
    const entry = await this.loadEntry(id);
    if (entry.cancelledAt) throw new ConflictError(`Numărul ${entry.number} este deja anulat.`);
    const cancelled = await this.inOpenYear(user, entry.year, (client) => this.repo.cancel(client, id, user.id, cleanReason));
    if (!cancelled) throw new ConflictError(`Numărul ${entry.number} este deja anulat.`);
    return cancelled;
  }

  /** Cancels entries whose source disappeared; runs in the caller's transaction, no permission check. */
  async cancelSystem(client: PoolClient, ids: number[], reason: string): Promise<void> {
    for (const id of ids) await this.repo.cancel(client, id, null, reason);
  }

  async closeYear(user: RegistryUser, year: number): Promise<RegistryYearDto> {
    if (!Number.isInteger(year) || year >= registryDateFor(new Date()).year) {
      throw new ValidationError('Doar anii încheiați se pot închide.');
    }
    // Counted under the year lock: no number can be taken or cancelled between the count and the close.
    await inTransaction(async (client) => {
      await setAuditActor(client, { userId: user.id, source: 'registry' });
      const locked = await this.repo.lockYear(client, year);
      if (!locked) throw new NotFoundError('Anul nu există în registru.');
      if (locked.closed) throw new ConflictError(`Anul ${year} este închis.`);
      const summary = await this.repo.yearSummary(client, year);
      const userName = await this.repo.userDisplayName(user.id, client);
      if (!(await this.repo.closeYear(client, year, user.id, closingNote(summary, userName)))) {
        throw new ConflictError(`Anul ${year} este închis.`);
      }
    });
    return (await this.repo.getYear(year))!;
  }

  async setStartNumber(user: RegistryUser, year: number, startNumber: number): Promise<RegistryYearDto> {
    // Under the year-row lock no allocation can slip in between the checks and the update.
    await inTransaction(async (client) => {
      await setAuditActor(client, { userId: user.id, source: 'registry' });
      const locked = await this.repo.lockYear(client, year);
      if (!locked) throw new NotFoundError('Anul nu există în registru.');
      if (locked.closed) throw new ConflictError(`Anul ${year} este închis.`);
      if ((await this.repo.countNonLegacy(year, client)) > 0) {
        throw new ConflictError('Numărul de pornire nu mai poate fi schimbat: s-au dat deja numere.');
      }
      const maxLegacy = await this.repo.maxLegacyNumber(year, client);
      if (!Number.isInteger(startNumber) || startNumber < 1 || startNumber <= maxLegacy) {
        throw new ValidationError(`Numărul de pornire trebuie să fie mai mare decât ${maxLegacy}.`);
      }
      await this.repo.setStartNumber(client, year, startNumber, user.id);
    });
    return (await this.repo.getYear(year))!;
  }

  list(filter: RegistryListFilter): Promise<RegistryEntryDto[]> {
    return this.repo.list(filter);
  }

  listYears(): Promise<RegistryYearDto[]> {
    return this.repo.listYears();
  }

  getYear(year: number): Promise<RegistryYearDto | null> {
    return this.repo.getYear(year);
  }
}
