import { PoolClient } from 'pg';
import { pool } from '../config/database';
import { MemberRepository } from '../repositories/MemberRepository';
import { AccessAuditRepository } from '../repositories/AccessAuditRepository';
import { UserRepository } from '../repositories/UserRepository';
import { AuthService } from './AuthService';
import { invalidateAccess } from '../access/accessCache';
import { AuditSource, setAuditActor, withAuditActor } from '../audit/actor';
import { NotFoundError, ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';
import { todayInBucharest } from '../utils/bucharestDate';
import { Member, MemberStatus, MemberStatusHistoryEntry } from '../types';
import {
  AccountImpact, blockAccountsOfMember, previewAccountsOfMember, reactivateAccountsOfMember,
} from './memberStatusAccounts';

const logger = new Logger('MemberStatusService');

export const MEMBER_STATUSES: MemberStatus[] = ['active', 'transfer', 'excluded', 'deceased', 'manual'];
/** Statuses whose reason the person must give; a transfer has its church, a death its date */
const REASON_REQUIRED: MemberStatus[] = ['excluded', 'manual'];

export interface StatusChange {
  status: string;
  reason?: string | null;
  transferToChurch?: string | null;
  notes?: string | null;
  /** YYYY-MM-DD; today when absent */
  effectiveDate?: string | null;
  /**
   * Transfer only: the family members who leave with this member. When given, exactly these move and
   * nobody else; when absent, the old rule applies (dependents follow the last active registered parent).
   */
  familyMemberIds?: number[];
}

export interface FamilyImpactMember {
  id: number;
  full_name: string;
  relationship_type: 'head' | 'spouse' | 'child';
  is_registered_member: boolean;
  /** Ticked at first: a dependent left without any active registered adult in the family */
  suggested: boolean;
}

export interface StatusImpact {
  accounts: AccountImpact[];
  /** Active members of the member's families, offered to move along on a transfer */
  family: FamilyImpactMember[];
}

export class MemberStatusService {
  private memberRepository = new MemberRepository();
  private accessAudit = new AccessAuditRepository();
  private userRepository = new UserRepository();
  private authService = new AuthService();

  async updateMemberStatus(memberId: number, change: StatusChange, userId: number, source?: AuditSource): Promise<Member> {
    const member = await this.memberRepository.findById(memberId);
    if (!member) throw new NotFoundError('Membru nu a fost găsit');

    const status = change.status as MemberStatus;
    if (!MEMBER_STATUSES.includes(status)) throw new ValidationError('Status invalid');
    if (REASON_REQUIRED.includes(status) && !change.reason?.trim()) throw new ValidationError('Motivul este obligatoriu');
    const effectiveDate = this.checkDate(change.effectiveDate);
    if (change.familyMemberIds?.length && status !== 'transfer') {
      throw new ValidationError('Doar la transfer se pot muta și membrii familiei');
    }

    const blockedAccounts: number[] = [];
    let reactivatedAccounts: number[] = [];
    const details = {
      reasonForLeaving: change.reason?.trim() || null,
      transferToChurch: change.transferToChurch?.trim() || null,
      notes: change.notes?.trim() || null,
      effectiveDate,
    };

    const result = await withAuditActor({ userId, source }, async client => {
      // Accounts are blocked only when someone leaves: correcting the details of a member who already left
      // must not block again an account an administrator chose to keep active
      const apply = async (id: number, wasActive: boolean) => {
        if (status !== 'active' && wasActive) {
          blockedAccounts.push(...await blockAccountsOfMember(client, this.accessAudit, id, userId, status));
        }
        return this.memberRepository.updateMemberStatus(id, status, details, userId, client);
      };

      const updated = await apply(memberId, member.member_status === 'active');
      if (status === 'active' && member.member_status !== 'active') {
        reactivatedAccounts = await reactivateAccountsOfMember(client, this.accessAudit, memberId, userId, status);
      }
      logger.info('Member status updated', { memberId, status, userId });

      if (status === 'transfer') {
        await setAuditActor(client, { userId, source: 'cascade_transfer' });
        if (change.familyMemberIds) {
          const allowed = new Set((await this.familyOf(client, memberId)).map(m => m.id));
          for (const id of new Set(change.familyMemberIds)) {
            if (!allowed.has(id)) throw new ValidationError('Persoana aleasă nu este un membru activ al familiei');
            await apply(id, true);
          }
        } else {
          await this.cascadeTransferToDependents(client, memberId, details.transferToChurch, userId);
        }
      }
      return updated;
    });

    // A blocked account is signed out everywhere at once, as when it is deactivated from the access page
    for (const accountId of blockedAccounts) {
      await this.authService.revokeAllUserTokens(accountId, 'Cont blocat la schimbarea statusului de membru');
      await this.userRepository.markSessionsRevoked(accountId);
      invalidateAccess(accountId);
    }
    reactivatedAccounts.forEach(accountId => invalidateAccess(accountId));
    return result;
  }

  /** What a change to `status` would do, shown before the person confirms */
  async getImpact(memberId: number, status: string, actorId: number): Promise<StatusImpact> {
    const member = await this.memberRepository.findById(memberId);
    if (!member) throw new NotFoundError('Membru nu a fost găsit');
    if (!MEMBER_STATUSES.includes(status as MemberStatus)) throw new ValidationError('Status invalid');
    const accounts = await previewAccountsOfMember(pool, memberId, actorId, status);
    const family = status === 'transfer' ? await this.familyOf(pool, memberId) : [];
    return { accounts, family };
  }

  async getHistory(memberId: number): Promise<MemberStatusHistoryEntry[]> {
    return this.memberRepository.findStatusHistory(memberId);
  }

  private checkDate(value: string | null | undefined): string | null {
    if (!value) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) throw new ValidationError('Data este invalidă');
    if (value > todayInBucharest()) throw new ValidationError('Data nu poate fi în viitor');
    return value;
  }

  /** The other active members of every family this member belongs to */
  private async familyOf(db: Pick<PoolClient, 'query'>, memberId: number): Promise<FamilyImpactMember[]> {
    const { rows } = await db.query(
      `WITH fams AS (
         SELECT id AS family_id FROM families WHERE head_of_household_id = $1
         UNION SELECT family_id FROM family_relationships WHERE member_id = $1
       ), people AS (
         SELECT f.id AS family_id, f.head_of_household_id AS member_id, 'head' AS relationship_type
         FROM families f JOIN fams ON fams.family_id = f.id WHERE f.head_of_household_id IS NOT NULL
         UNION
         SELECT fr.family_id, fr.member_id, CASE WHEN fr.relationship_type = 'spouse' THEN 'spouse' ELSE 'child' END
         FROM family_relationships fr JOIN fams ON fams.family_id = fr.family_id
       )
       SELECT DISTINCT ON (m.id) m.id, m.full_name, p.relationship_type, m.is_registered_member,
         (NOT m.is_registered_member AND NOT EXISTS (
            SELECT 1 FROM people o JOIN members om ON om.id = o.member_id
            WHERE o.family_id = p.family_id AND om.id NOT IN ($1, m.id)
              AND om.is_registered_member AND om.member_status = 'active' AND om.deleted = false)) AS suggested
       FROM people p JOIN members m ON m.id = p.member_id
       WHERE m.id <> $1 AND m.member_status = 'active' AND m.deleted = false
       ORDER BY m.id, CASE p.relationship_type WHEN 'head' THEN 0 WHEN 'spouse' THEN 1 ELSE 2 END`,
      [memberId]
    );
    const order = { head: 0, spouse: 1, child: 2 } as const;
    return (rows as FamilyImpactMember[]).sort((a, b) => order[a.relationship_type] - order[b.relationship_type]);
  }

  /**
   * The rule kept for callers that do not choose (a transfer certificate): when the transferred member was the
   * last active registered adult of a family, its active dependents are transferred too.
   */
  private async cascadeTransferToDependents(
    client: PoolClient, memberId: number, transferToChurch: string | null, userId: number
  ): Promise<void> {
    const dependents = (await this.familyOf(client, memberId)).filter(m => m.suggested);
    for (const dependent of dependents) {
      await this.memberRepository.updateMemberStatus(dependent.id, 'transfer', {
        reasonForLeaving: `Transfer automat - părintele ${memberId} transferat`,
        transferToChurch,
        notes: 'Transferat automat deoarece nu mai există părinți activi în familie',
      }, userId, client);
      logger.info('Dependent member automatically transferred', { dependentId: dependent.id, parentId: memberId });
    }
  }
}
