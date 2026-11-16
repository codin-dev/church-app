import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { PoolClient } from 'pg';
import { invalidateAccess } from '../access/accessCache';
import { inTransaction } from '../access/transaction';
import { ADMIN_ROLE } from '../access/checks';
import { SENIOR_PASTOR_ROLE, syncSeniorPastorRole } from '../access/seniorPastorRole';
import { isPlaceholderEmail } from '../access/format';
import { effectiveAccess } from '../access/zones';
import { AccessUserRepository } from '../repositories/AccessUserRepository';
import { AccessRoleRepository } from '../repositories/AccessRoleRepository';
import { AccessAuditRepository } from '../repositories/AccessAuditRepository';
import { UserRepository } from '../repositories/UserRepository';
import { AuthService } from './AuthService';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors';
import type { MemberOptionDto, UserDetailDto, UserListItemDto } from '../types/access';
import { LeaderRoleOnLinkDeps, defaultLeaderRoleOnLinkDeps, grantLeaderRoleOnLink } from './LeaderRoleOnLink';
import { LEADER_ROLE, type ServantActor } from './ServantLeadership';

const LAST_ADMIN = 'Trebuie să rămână cel puțin un administrator activ.';
const seniorPastorByPick = (roleName: string) =>
  `Rolul ${roleName} se schimbă din pagina Slujitori biserică, la Semnatari documente.`;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Deps = {
  users: AccessUserRepository;
  roles: Pick<AccessRoleRepository, 'findById' | 'findByKey'>;
  audit: AccessAuditRepository;
  auth: Pick<AuthService, 'requestPasswordReset' | 'revokeAllUserTokens'>;
  userRepo: Pick<UserRepository, 'markSessionsRevoked' | 'findByEmail' | 'findByMemberId'>;
  /** What a leading position needs when its member gets an account; defaults to the real repositories */
  leaders?: LeaderRoleOnLinkDeps;
};

export interface InviteInput {
  email: string;
  memberId?: number;
  displayName?: string;
  roleIds: number[];
}

export class AccessUserService {
  private deps: Deps;

  constructor(deps?: Deps) {
    this.deps = deps ?? {
      users: new AccessUserRepository(),
      roles: new AccessRoleRepository(),
      audit: new AccessAuditRepository(),
      auth: new AuthService(),
      userRepo: new UserRepository(),
    };
  }

  list(): Promise<UserListItemDto[]> {
    return this.deps.users.list();
  }

  membersWithoutAccount(search: string): Promise<MemberOptionDto[]> {
    return this.deps.users.membersWithoutAccount(search);
  }

  async getDetail(userId: number): Promise<UserDetailDto> {
    const user = await this.requireUser(userId);
    const roles = await this.deps.users.rolesWithPermissions(userId);
    const isFullAccess = roles.some(r => r.ref.key === ADMIN_ROLE);
    return { ...user, isFullAccess, effective: isFullAccess ? [] : effectiveAccess(roles) };
  }

  async assignRole(actorId: number, userId: number, roleId: number): Promise<void> {
    await this.requireUser(userId);
    const role = await this.requireRole(roleId);
    if (role.key === SENIOR_PASTOR_ROLE) throw new ValidationError(seniorPastorByPick(role.displayName));
    let changed: number[] = [];
    await this.inTransaction(userId, async client => {
      const added = await this.deps.users.assignRole(client, userId, roleId, actorId);
      if (!added) return;
      await this.deps.audit.insert(client, {
        actorUserId: actorId, action: 'role_assigned', targetUserId: userId, targetRoleId: roleId,
        details: { roleName: role.displayName },
      });
      // A claimed account gets no leader role by itself; when an admin gives the Pastor role to the main pastor,
      // the Senior pastor role that follows the pick comes with it
      if (role.key === LEADER_ROLE) changed = await syncSeniorPastorRole(client, actorId);
    });
    changed.forEach(invalidateAccess);
  }

  async revokeRole(actorId: number, userId: number, roleId: number): Promise<void> {
    const role = await this.requireRole(roleId);
    if (role.key === SENIOR_PASTOR_ROLE) throw new ValidationError(seniorPastorByPick(role.displayName));
    const isAdminRole = role.key === ADMIN_ROLE;
    if (isAdminRole && actorId === userId) {
      throw new ValidationError('Nu îți poți scoate singur rolul de administrator.');
    }
    const user = await this.requireUser(userId);
    let changed: number[] = [];
    await this.inTransaction(userId, async client => {
      if (isAdminRole && user.isActive) await this.ensureAnotherAdmin(client);
      // A revoked Pastor role must not come back at a pending password change
      if (role.key === LEADER_ROLE) await this.deps.users.clearLeaderRolePending(client, userId);
      const removed = await this.deps.users.revokeRole(client, userId, roleId);
      if (!removed) return;
      await this.deps.audit.insert(client, {
        actorUserId: actorId, action: 'role_revoked', targetUserId: userId, targetRoleId: roleId,
        details: { roleName: role.displayName },
      });
      // Without Pastor the account cannot keep the Senior pastor role
      if (role.key === LEADER_ROLE) changed = await syncSeniorPastorRole(client, actorId);
    });
    changed.forEach(invalidateAccess);
  }

  async deactivate(actorId: number, userId: number): Promise<void> {
    if (actorId === userId) throw new ValidationError('Nu îți poți dezactiva propriul cont.');
    const user = await this.requireUser(userId);
    if (!user.isActive) return;
    await this.inTransaction(userId, async client => {
      if (user.roles.some(r => r.key === ADMIN_ROLE)) await this.ensureAnotherAdmin(client);
      await this.deps.users.setActive(client, userId, false);
      await this.deps.audit.insert(client, { actorUserId: actorId, action: 'user_deactivated', targetUserId: userId });
    });
    await this.endSessions(userId, 'Cont dezactivat de administrator');
  }

  async reactivate(actorId: number, userId: number): Promise<void> {
    const user = await this.requireUser(userId);
    if (user.isActive) return;
    // An account activated online is opened only from the approvers' list.
    if (user.pendingApproval) throw new ValidationError('Contul așteaptă aprobarea. Aprobă-l din «Cereri de activare».');
    await this.inTransaction(userId, async client => {
      await this.deps.users.setActive(client, userId, true);
      await this.deps.audit.insert(client, { actorUserId: actorId, action: 'user_reactivated', targetUserId: userId });
    });
  }

  async revokeSessions(actorId: number, userId: number): Promise<void> {
    await this.requireUser(userId);
    await this.inTransaction(userId, client =>
      this.deps.audit.insert(client, { actorUserId: actorId, action: 'user_sessions_revoked', targetUserId: userId })
    );
    await this.endSessions(userId, 'Deconectat de administrator');
  }

  async sendPasswordReset(actorId: number, userId: number): Promise<void> {
    const user = await this.requireUser(userId);
    if (!user.hasRealEmail) throw new ValidationError('Contul nu are o adresă de email reală.');
    await this.deps.auth.requestPasswordReset(user.email);
    await this.inTransaction(userId, client =>
      this.deps.audit.insert(client, { actorUserId: actorId, action: 'password_reset_sent', targetUserId: userId })
    );
  }

  async linkMember(actor: ServantActor, userId: number, memberId: number): Promise<void> {
    const actorId = actor.id;
    await this.requireUser(userId);
    if (await this.deps.users.memberHasAccount(memberId)) throw new ConflictError('Membrul are deja un cont.');
    let changed: number[] = [];
    await this.inTransaction(userId, async client => {
      await this.deps.users.linkMember(client, userId, memberId);
      await this.deps.audit.insert(client, {
        actorUserId: actorId, action: 'user_member_linked', targetUserId: userId, details: { memberId },
      });
      // A new link is a new decision: an earlier pending grant is cancelled, and an authorised actor sets it again
      await this.deps.users.clearLeaderRolePending(client, userId);
      // A member who already holds a leading position brings the Pastor role, if the actor may give it.
      const leaders = this.deps.leaders ?? (this.deps.leaders = defaultLeaderRoleOnLinkDeps());
      const granted = await grantLeaderRoleOnLink(client, actor, userId, memberId, leaders);
      // Then the Senior pastor role follows the pick, for an account that holds Pastor
      changed = [...(granted ? [userId] : []), ...await syncSeniorPastorRole(client, actorId)];
    });
    changed.forEach(invalidateAccess);
  }

  /** Changes the address the person signs in with; the linked member file gets the same address. */
  async changeEmail(actorId: number, userId: number, rawEmail: string): Promise<void> {
    const email = rawEmail.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(email) || isPlaceholderEmail(email)) {
      throw new ValidationError('Adresa de email nu este validă.');
    }
    const user = await this.requireUser(userId);
    if (user.email.toLowerCase() === email) return;
    const other = await this.deps.userRepo.findByEmail(email);
    if (other && other.id !== userId) throw new ConflictError('Există deja un cont cu această adresă de email.');
    await this.inTransaction(userId, async client => {
      await this.deps.users.setEmail(client, userId, email);
      await this.deps.audit.insert(client, {
        actorUserId: actorId, action: 'user_email_changed', targetUserId: userId,
        details: { from: user.hasRealEmail ? user.email : null, to: email },
      });
    });
  }

  /**
   * Called when a member file's email changes. Administrators move the sign-in address with it;
   * anyone else may only replace a placeholder address, and never an administrator's, so editing
   * a member file cannot be used to take over someone's account.
   */
  async syncEmailFromMember(actor: { id: number; isAdmin: boolean }, memberId: number, email: string): Promise<void> {
    const account = await this.deps.userRepo.findByMemberId(memberId);
    if (!account || account.email.toLowerCase() === email.trim().toLowerCase()) return;
    const user = await this.requireUser(account.id);
    const targetIsAdmin = user.roles.some(r => r.key === ADMIN_ROLE);
    if (!actor.isAdmin && (!isPlaceholderEmail(user.email) || targetIsAdmin)) return;
    await this.changeEmail(actor.id, account.id, email);
  }

  async invite(actorId: number, input: InviteInput): Promise<{ userId: number }> {
    const email = input.email.trim().toLowerCase();
    const displayName = input.displayName?.trim() || null;
    if (!EMAIL_PATTERN.test(email)) throw new ValidationError('Adresa de email nu este validă.');
    if (!input.memberId && !displayName) {
      throw new ValidationError('Numele este obligatoriu când contul nu e legat de un membru.');
    }
    if (await this.deps.userRepo.findByEmail(email)) {
      throw new ConflictError('Există deja un cont cu această adresă de email.');
    }
    if (input.memberId && await this.deps.users.memberHasAccount(input.memberId)) {
      throw new ConflictError('Membrul are deja un cont.');
    }
    const memberRole = await this.deps.roles.findByKey('member');
    const roles: { id: number; key: string; displayName: string }[] =
      await Promise.all([...new Set(input.roleIds)].map(id => this.requireRole(id)));
    if (roles.some(r => r.key === SENIOR_PASTOR_ROLE)) {
      throw new ValidationError(seniorPastorByPick(roles.find(r => r.key === SENIOR_PASTOR_ROLE)!.displayName));
    }
    if (memberRole && !roles.some(r => r.id === memberRole.id)) roles.unshift(memberRole);

    // Nobody ever sees this password: the person sets their own through the reset link.
    const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
    let userId = 0;
    let changed: number[] = [];
    await this.inTransaction(null, async client => {
      userId = await this.deps.users.createInvited(client, {
        email, memberId: input.memberId ?? null, displayName, passwordHash,
      });
      for (const role of roles) await this.deps.users.assignRole(client, userId, role.id, actorId);
      await this.deps.audit.insert(client, {
        actorUserId: actorId, action: 'user_invited', targetUserId: userId,
        details: { roleNames: roles.map(r => r.displayName), roleIds: roles.map(r => r.id) },
      });
      if (input.memberId) changed = await syncSeniorPastorRole(client, actorId);
    });
    changed.forEach(invalidateAccess);
    await this.deps.auth.requestPasswordReset(email, { invitation: true });
    return { userId };
  }

  private async requireUser(userId: number) {
    const user = await this.deps.users.findById(userId);
    if (!user) throw new NotFoundError('Utilizatorul nu există.');
    return user;
  }

  private async requireRole(roleId: number) {
    const role = await this.deps.roles.findById(roleId);
    if (!role) throw new NotFoundError('Rolul nu există.');
    return role;
  }

  private async ensureAnotherAdmin(client: PoolClient): Promise<void> {
    if (await this.deps.users.countActiveAdminsForUpdate(client) <= 1) throw new ConflictError(LAST_ADMIN);
  }

  private async endSessions(userId: number, reason: string): Promise<void> {
    await this.deps.auth.revokeAllUserTokens(userId, reason);
    await this.deps.userRepo.markSessionsRevoked(userId);
    invalidateAccess(userId);
  }

  /** Runs the write in a transaction, then drops the cached access of the affected user. */
  private async inTransaction(userId: number | null, work: (client: PoolClient) => Promise<unknown>): Promise<void> {
    await inTransaction(work);
    if (userId !== null) invalidateAccess(userId);
  }
}
