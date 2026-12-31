import { AccountClaimReviewRepository, PendingClaim } from '../repositories/AccountClaimReviewRepository';
import { withAuditActor } from '../audit/actor';
import { assignClaimRoles } from '../access/autoRoles';
import { invalidateAccess } from '../access/accessCache';
import { isPlaceholderEmail } from '../access/format';
import { notifyApplicant } from './approvalNotifier';
import { ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';

const logger = new Logger('AccountClaimReviewService');
const NOT_PENDING = 'Cererea nu mai este în așteptare.';
const MEMBER_NOT_ACTIVE = 'Membrul nu mai este activ în evidență. Respinge cererea.';

/**
 * Approval of accounts activated online (see AccountClaimService). Approval finishes what the claim
 * left for it: roles, the email in the member file, the welcome email. Rejection deletes the account.
 */
export class AccountClaimReviewService {
  constructor(
    private repository = new AccountClaimReviewRepository()
  ) {}

  listPending(): Promise<PendingClaim[]> {
    return this.repository.listPending();
  }

  async approve(actorId: number, userId: number): Promise<void> {
    const claim = await withAuditActor({ userId: actorId, source: 'account_claim' }, async client => {
      const locked = await this.repository.lockPending(client, userId);
      if (!locked) throw new ValidationError(NOT_PENDING);
      // The member may have left, died or been deleted since the claim: the account must not open then.
      if (!locked.memberActive) throw new ValidationError(MEMBER_NOT_ACTIVE);
      await this.repository.markApproved(client, userId);
      await assignClaimRoles(client, userId, locked.churchPosition);
      // A member file that shares a relative's email keeps it; only an empty one takes the new address.
      const fileEmail = locked.memberEmail?.trim() ?? '';
      if (!isPlaceholderEmail(locked.login) && (!fileEmail || isPlaceholderEmail(fileEmail))) {
        await this.repository.setMemberEmail(client, locked.memberId, locked.login);
      }
      return locked;
    });
    invalidateAccess(userId);
    logger.info('Account claim approved', { userId, actorId });

    await notifyApplicant({ form: 'account', channel: claim.channel, contact: claim.contact, login: claim.login }, 'approved');
  }

  async reject(actorId: number, userId: number): Promise<void> {
    const claim = await withAuditActor({ userId: actorId, source: 'account_claim' }, async client => {
      const locked = await this.repository.lockPending(client, userId);
      if (!locked) throw new ValidationError(NOT_PENDING);
      await this.repository.deletePending(client, userId);
      return locked;
    });
    await notifyApplicant({ form: 'account', channel: claim.channel, contact: claim.contact }, 'rejected');
    logger.info('Account claim rejected', { userId, actorId });
  }
}
