import type { PoolClient } from 'pg';
import {
  DraftChanges, LetterListFilter, LetterRepository, LetterRow, LetterState, NewLetter,
} from '../repositories/LetterRepository';
import { RegistryRepository } from '../repositories/RegistryRepository';
import type { LetterTypeRow } from '../repositories/LetterTypeRepository';
import type { AllocateInput } from '../types/registry';
import { inTransaction } from '../access/transaction';
import { formatRegistryDate } from '../utils/registryDate';
import { ForbiddenError, NotFoundError, ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';
import { LetterTypeService } from './LetterTypeService';
import { RegistryService } from './RegistryService';
import { SettingsService } from './SettingsService';
import { LetterPdfService } from './LetterPdfService';
import { MISSING_VALUE, renderTemplate, sanitizeCertificateHtml } from './certificateText';
import { LetterVariant, formatMemberAddress, letterValues, pickBody } from './letterText';
import { CONFIDENTIAL_SUBJECT, ConfidentialAccess, canSeeLetter, canWriteLetter } from './letterAccess';
import { displayChurchName } from '../utils/churchName';
import { loadLeaderWords } from './leaderWords';
import { assertChurchNamed } from './assertChurchNamed';

const logger = new Logger('LetterService');

/** A letter as the dashboard shows it; cancelled = issued, with its registry number cancelled. */
export interface LetterDto {
  id: number;
  letterTypeId: number;
  letterTypeName: string;
  state: LetterState;
  memberId: number | null;
  recipientName: string;
  recipientAddress: string;
  variant: LetterVariant;
  title: string;
  bodyHtml: string;
  signPastor: boolean;
  signSecretary: boolean;
  showStamp: boolean;
  letterNumber: string | null;
  registryEntryId: number | null;
  replacesLetterId: number | null;
  replacedById: number | null;
  isConfidential: boolean;
  issuedAt: string | null;
  createdAt: string;
}

export interface NewDraftInput {
  letterTypeId: number;
  memberId?: number | null;
  recipientName?: string;
  recipientAddress?: string;
  variant?: LetterVariant;
}

export interface DraftInput {
  recipientName?: string;
  recipientAddress?: string;
  variant?: LetterVariant;
  title?: string;
  bodyHtml?: string;
}

/** Everything the service reaches outside itself; tests pass fakes. */
export interface LetterServiceDeps {
  repository: LetterRepository;
  getType(id: number): Promise<LetterTypeRow>;
  churchInfo(): Promise<{ churchName: string; churchAddress: string }>;
  /** Refuses with a Romanian message while the church has no name */
  assertNamed(): Promise<void>;
  allocate(client: PoolClient, input: AllocateInput): Promise<{ id: number; number: number; registeredOn: string }>;
  cancelNumber(entryId: number, reason: string): Promise<void>;
  generatePdf(letter: LetterRow, letterNumber: string): Promise<string>;
  transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T>;
}

export const GENERATION_FAILED = 'Eroare la generare';

// An issue that has held its number this long stopped halfway (restart, crash); issuing again finishes it
const STALE_ISSUE_MS = 5 * 60 * 1000;

/** True while another issue of this draft is running: it holds a live number taken moments ago. */

/** A confidential letter someone may only read; the "not found" for those who may not see it comes from getRow */
async function assertWritable(letter: LetterRow, access: ConfidentialAccess): Promise<void> {
  if (!canWriteLetter(letter.is_confidential, access)) {
    throw new ForbiddenError(`Doar ${(await loadLeaderWords()).thePlural} pot scrie, emite sau modifica scrisorile confidențiale`);
  }
}

function isBeingIssued(letter: LetterRow): boolean {
  if (!letter.registry_entry_id || letter.registry_cancelled_at) return false;
  return Date.now() - new Date(letter.updated_at).getTime() < STALE_ISSUE_MS;
}

function defaultDeps(): LetterServiceDeps {
  const types = new LetterTypeService();
  const settings = new SettingsService();
  const registry = new RegistryRepository();
  const registryService = new RegistryService();
  const pdf = new LetterPdfService();
  return {
    repository: new LetterRepository(),
    getType: id => types.get(id),
    assertNamed: () => assertChurchNamed(settings),
    churchInfo: async () => {
      const s = await settings.getSettings();
      return { churchName: displayChurchName(s.church_name), churchAddress: s.church_address || '' };
    },
    allocate: (client, input) => registry.allocate(client, input),
    cancelNumber: async (entryId, reason) => {
      try {
        await inTransaction(client => registryService.cancelSystem(client, [entryId], reason));
      } catch (error) {
        logger.error('Failed to cancel the registry number of a failed letter issue', error as Error);
      }
    },
    generatePdf: (letter, letterNumber) => pdf.generate(letter, letterNumber),
    transaction: inTransaction,
  };
}

export function toLetterDto(row: LetterRow): LetterDto {
  const state: LetterState = row.status === 'draft' ? 'draft' : row.registry_cancelled_at ? 'cancelled' : 'issued';
  return {
    id: row.id,
    letterTypeId: row.letter_type_id,
    letterTypeName: row.letter_type_name,
    state,
    memberId: row.member_id,
    recipientName: row.recipient_name,
    recipientAddress: row.recipient_address,
    variant: row.recipient_variant,
    title: row.title,
    bodyHtml: row.body_html,
    signPastor: row.sign_pastor,
    signSecretary: row.sign_secretary,
    showStamp: row.show_stamp,
    letterNumber: row.letter_number,
    registryEntryId: row.registry_entry_id,
    replacesLetterId: row.replaces_letter_id,
    replacedById: row.replaced_by_id,
    isConfidential: row.is_confidential,
    issuedAt: row.issued_at ? new Date(row.issued_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

/** Letters: drafted from a type, issued with an outgoing registry number and a PDF, never changed once issued. */
export class LetterService {
  private deps: LetterServiceDeps;

  constructor(deps?: LetterServiceDeps) {
    this.deps = deps ?? defaultDeps();
  }

  async createDraft(input: NewDraftInput, userId: number, access: ConfidentialAccess = 'none'): Promise<LetterDto> {
    const type = await this.deps.getType(input.letterTypeId);
    if (!canWriteLetter(type.is_confidential, access)) throw new NotFoundError('Tipul de scrisoare nu a fost găsit');
    if (!type.is_active) throw new ValidationError('Tipul de scrisoare nu mai este folosit');

    const member = input.memberId ? await this.deps.repository.findMember(input.memberId) : null;
    if (input.memberId && !member) throw new NotFoundError('Membrul nu a fost găsit');

    const variant: LetterVariant = input.variant ?? (member?.gender === 'F' ? 'F' : member ? 'M' : 'N');
    const recipientName = (input.recipientName ?? member?.full_name ?? '').trim();
    const recipientAddress = (input.recipientAddress ?? (member ? formatMemberAddress(member) : '')).trim();
    const church = await this.deps.churchInfo();
    const bodyHtml = renderTemplate(pickBody(type, variant), letterValues({
      recipientName,
      recipientAddress,
      birthDate: member?.birth_date,
      memberSince: member?.member_since,
      baptismDate: member?.baptism_date,
      ...church,
      issuedOn: new Date(),
    }));

    const id = await this.deps.repository.insert({
      letterTypeId: type.id,
      memberId: member?.id ?? null,
      recipientName,
      recipientAddress,
      recipientVariant: variant,
      title: type.title,
      bodyHtml,
      signPastor: type.sign_pastor,
      signSecretary: type.sign_secretary,
      showStamp: type.show_stamp,
      replacesLetterId: null,
      createdBy: userId,
    });
    return this.getById(id, access);
  }

  /** Changes a draft; a new variant does not rewrite the text, so edits are never lost. */
  async updateDraft(id: number, input: DraftInput, access: ConfidentialAccess = 'none'): Promise<LetterDto> {
    const letter = await this.getRow(id, access);
    await assertWritable(letter, access);
    if (letter.status !== 'draft') throw new ValidationError('Scrisoarea a fost emisă și nu mai poate fi modificată');
    const changes: DraftChanges = {
      recipientName: input.recipientName?.trim(),
      recipientAddress: input.recipientAddress?.trim(),
      recipientVariant: input.variant,
      title: input.title?.trim() || undefined,
      bodyHtml: input.bodyHtml === undefined ? undefined : sanitizeCertificateHtml(input.bodyHtml),
    };
    if (!(await this.deps.repository.updateDraft(id, changes))) {
      throw new ValidationError('Scrisoarea se emite acum și nu mai poate fi modificată');
    }
    return this.getById(id, access);
  }

  async deleteDraft(id: number, access: ConfidentialAccess = 'none'): Promise<void> {
    const letter = await this.getRow(id, access);
    await assertWritable(letter, access);
    if (letter.status !== 'draft') throw new ValidationError('Doar ciornele pot fi șterse');
    if (!(await this.deps.repository.deleteDraft(id))) {
      throw new ValidationError('Scrisoarea are un număr din registru, luat la emitere. Apăsați din nou „Emite scrisoarea” sau anulați numărul din registru.');
    }
  }

  /**
   * Takes the next outgoing number and prints the PDF. The number is taken and held on the letter under a row
   * lock, so a second issue of the same letter waits and then refuses; a failed PDF gives the number back.
   */
  async issue(id: number, userId: number, access: ConfidentialAccess = 'none'): Promise<LetterDto> {
    await this.deps.assertNamed();
    const { letter, entry } = await this.deps.transaction(async client => {
      const letter = await this.deps.repository.lockForIssue(client, id);
      if (!letter || !canSeeLetter(letter.is_confidential, access)) throw new NotFoundError('Scrisoarea nu a fost găsită');
      await assertWritable(letter, access);
      if (letter.status !== 'draft') throw new ValidationError('Scrisoarea a fost deja emisă');
      if (isBeingIssued(letter)) throw new ValidationError('Scrisoarea se emite deja');
      if (!letter.recipient_name.trim() || !letter.recipient_address.trim() || letter.body_html.includes(MISSING_VALUE)) {
        throw new ValidationError('Completați câmpurile lipsă înainte de emitere');
      }
      const entry = await this.deps.allocate(client, {
        direction: 'out',
        category: 'letter',
        // The registry is read by more people than confidential letters are
        subject: letter.is_confidential ? CONFIDENTIAL_SUBJECT : `${letter.letter_type_name} · ${letter.recipient_name}`,
        counterparty: letter.is_confidential ? null : letter.recipient_name,
        sourceType: 'letter',
        sourceId: letter.id,
        createdBy: userId,
      });
      await this.deps.repository.setRegistryEntry(client, letter.id, entry.id);
      return { letter, entry };
    });

    const letterNumber = `Nr. ${entry.number} din ${formatRegistryDate(entry.registeredOn)}`;
    try {
      const filePath = await this.deps.generatePdf(letter, letterNumber);
      await this.deps.repository.markIssued(id, { letterNumber, filePath, issuedBy: userId });
    } catch (error) {
      await this.deps.cancelNumber(entry.id, GENERATION_FAILED);
      await this.deps.transaction(client => this.deps.repository.setRegistryEntry(client, id, null));
      throw error;
    }
    logger.info('Letter issued', { letterId: id, registryEntryId: entry.id, issuedBy: userId });
    return this.getById(id, access);
  }

  /** A new draft for a letter whose number was cancelled; the cancelled letter stays as it went out. */
  async reissue(id: number, userId: number, access: ConfidentialAccess = 'none'): Promise<LetterDto> {
    const old = await this.getRow(id, access);
    await assertWritable(old, access);
    if (old.status !== 'issued' || !old.registry_cancelled_at) {
      throw new ValidationError('Anulați mai întâi numărul din registru');
    }
    if (old.replaced_by_id) throw new ValidationError('Scrisoarea are deja o înlocuire. Deschideți-o din lista de scrisori.');
    const copy: NewLetter = {
      letterTypeId: old.letter_type_id,
      memberId: old.member_id,
      recipientName: old.recipient_name,
      recipientAddress: old.recipient_address,
      recipientVariant: old.recipient_variant,
      title: old.title,
      bodyHtml: old.body_html,
      signPastor: old.sign_pastor,
      signSecretary: old.sign_secretary,
      showStamp: old.show_stamp,
      replacesLetterId: old.id,
      createdBy: userId,
    };
    return this.getById(await this.deps.repository.insert(copy), access);
  }

  async list(filter: LetterListFilter, access: ConfidentialAccess = 'none'): Promise<LetterDto[]> {
    return (await this.deps.repository.list({ ...filter, includeConfidential: access !== 'none' })).map(toLetterDto);
  }

  async listForMember(memberId: number): Promise<LetterDto[]> {
    return (await this.deps.repository.listForMember(memberId)).map(toLetterDto);
  }

  /** Letters issued to the member of this account (cancelled ones included); none for an account with no member. */
  async listMine(userId: number): Promise<LetterDto[]> {
    const memberId = await this.deps.repository.memberIdForUser(userId);
    return memberId ? this.listForMember(memberId) : [];
  }

  /** One letter issued to the member of this account; anything else reads as not found. */
  async issuedForUser(userId: number, id: number): Promise<LetterRow> {
    const [memberId, row] = await Promise.all([
      this.deps.repository.memberIdForUser(userId),
      this.deps.repository.findById(id),
    ]);
    if (!memberId || !row || row.member_id !== memberId || row.status !== 'issued') {
      throw new NotFoundError('Scrisoarea nu a fost găsită');
    }
    return row;
  }

  /** The confidential letters a pastor gave to this account's member, for Documentele mele; never drafts */
  async listShared(userId: number): Promise<LetterDto[]> {
    return (await this.deps.repository.listSharedWith(userId)).map(toLetterDto);
  }

  /** One issued confidential letter given to this account's member; anything else reads as not found */
  async sharedRow(id: number, userId: number): Promise<LetterRow> {
    const row = await this.deps.repository.findById(id);
    if (!row || !row.is_confidential || row.status !== 'issued' || !(await this.deps.repository.isSharedWith(id, userId))) {
      throw new NotFoundError('Scrisoarea nu a fost găsită');
    }
    return row;
  }

  async getById(id: number, access: ConfidentialAccess = 'none'): Promise<LetterDto> {
    return toLetterDto(await this.getRow(id, access));
  }

  /** A letter this user may see; a confidential one is "not found" for those not allowed, so its existence stays hidden */
  async getRow(id: number, access: ConfidentialAccess = 'none'): Promise<LetterRow> {
    const row = await this.deps.repository.findById(id);
    if (!row || !canSeeLetter(row.is_confidential, access)) throw new NotFoundError('Scrisoarea nu a fost găsită');
    return row;
  }
}
