import { ConfidentialReaderRepository } from '../repositories/ConfidentialReaderRepository';
import { AccessChange, ConfidentialLogRepository, ReadAction } from '../repositories/ConfidentialLogRepository';
import { ForbiddenError, NotFoundError, ValidationError } from '../utils/errors';
import { ConfidentialAccess, confidentialAccess } from './letterAccess';
import { loadLeaderWords } from './leaderWords';

interface AccessUser { id: number; roles: string[] }

export interface ConfidentialReaderDto {
  memberId: number;
  name: string;
  hasAccount: boolean;
  grantedByName: string | null;
  grantedAt: string;
}

/** A pastor, with who gave them the role; selfAssigned flags someone who gave it to themselves */
export interface PastorDto {
  userId: number;
  name: string;
  assignedAt: string | null;
  assignedByName: string | null;
  selfAssigned: boolean;
  /** Given automatically when the account was claimed, because of the member's position */
  givenOnClaim: boolean;
}

export interface AccessChangeDto {
  actorName: string | null;
  action: AccessChange;
  targetName: string | null;
  letterTypeName: string | null;
  letterId: number | null;
  letterNumber: string | null;
  at: string;
}

export interface LetterReadDto {
  userName: string | null;
  action: ReadAction;
  isRecipient: boolean;
  at: string;
}

const iso = (value: Date | null) => (value ? new Date(value).toISOString() : null);

/** Who may read each confidential letter besides the pastors, decided by the pastors alone, letter by letter. */
export class ConfidentialReaderService {
  constructor(private repository = new ConfidentialReaderRepository(), private log = new ConfidentialLogRepository()) {}

  async accessFor(user: AccessUser): Promise<ConfidentialAccess> {
    return confidentialAccess(user);
  }

  async list(user: AccessUser, letterId: number): Promise<ConfidentialReaderDto[]> {
    await this.assertPastor(user);
    await this.assertConfidentialLetter(letterId);
    return (await this.repository.listForLetter(letterId)).map(r => ({
      memberId: r.member_id,
      name: r.name,
      hasAccount: r.has_account,
      grantedByName: r.granted_by_name,
      grantedAt: new Date(r.granted_at).toISOString(),
    }));
  }

  /** Everything the pastors' section shows: pastors and where their role came from, and the changes to who reads what */
  async overview(user: AccessUser): Promise<{
    pastors: PastorDto[]; history: AccessChangeDto[];
  }> {
    await this.assertPastor(user);
    const [pastors, history] = await Promise.all([this.log.pastors(), this.log.accessHistory()]);
    return {
      pastors: pastors.map(p => ({
        userId: p.user_id,
        name: p.name,
        assignedAt: iso(p.assigned_at),
        assignedByName: p.assigned_by_name,
        selfAssigned: p.assigned_by === p.user_id,
        givenOnClaim: p.given_on_claim === true,
      })),
      history: history.map(h => ({
        actorName: h.actor_name,
        action: h.action,
        targetName: h.target_name,
        letterTypeName: h.letter_type_name,
        letterId: h.letter_id,
        letterNumber: h.letter_number,
        at: iso(h.created_at)!,
      })),
    };
  }

  /** Writes down that someone opened or downloaded a confidential letter; ordinary letters are not logged */
  async recordRead(
    letter: { id: number; is_confidential: boolean }, userId: number, action: ReadAction, isRecipient = false
  ): Promise<void> {
    if (letter.is_confidential) await this.log.recordRead(letter.id, userId, action, isRecipient);
  }

  async reads(user: AccessUser, letterId: number): Promise<LetterReadDto[]> {
    await this.assertPastor(user);
    return (await this.log.readsFor(letterId)).map(r => ({
      userName: r.user_name, action: r.action, isRecipient: r.is_recipient, at: iso(r.created_at)!,
    }));
  }

  /** Any member may be named, with or without an account; one who makes an account later reads from then on */
  async add(user: AccessUser, letterId: number, memberId: number): Promise<void> {
    await this.assertPastor(user);
    await this.assertConfidentialLetter(letterId);
    if (!(await this.repository.memberExists(memberId))) throw new NotFoundError('Membrul nu a fost găsit');
    if (await this.repository.memberIsPastor(memberId)) {
      throw new ValidationError(`Este ${(await loadLeaderWords()).lower} și vede deja scrisorile confidențiale`);
    }
    await this.repository.add(letterId, memberId, user.id);
    await this.log.recordAccessChange(user.id, 'reader_added', { letterId, memberId });
  }

  async remove(user: AccessUser, letterId: number, memberId: number): Promise<void> {
    await this.assertPastor(user);
    await this.assertConfidentialLetter(letterId);
    await this.repository.remove(letterId, memberId);
    await this.log.recordAccessChange(user.id, 'reader_removed', { letterId, memberId });
  }

  /** A corrected letter is read by the same members as the one it replaces */
  copyReaders(fromLetterId: number, toLetterId: number): Promise<void> {
    return this.repository.copy(fromLetterId, toLetterId);
  }

  private async assertConfidentialLetter(letterId: number): Promise<void> {
    if (!(await this.repository.findLetter(letterId))?.is_confidential) throw new NotFoundError('Scrisoarea nu a fost găsită');
  }

  private async assertPastor(user: AccessUser): Promise<void> {
    if ((await this.accessFor(user)) !== 'full') {
      throw new ForbiddenError(`Doar ${(await loadLeaderWords()).thePlural} hotărăsc cine vede scrisorile confidențiale`);
    }
  }
}
