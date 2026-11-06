import {
  MemberRepository,
  MemberFilters,
  PaginationParams,
} from '../repositories/MemberRepository';
import { FamilyRepository } from '../repositories/FamilyRepository';
import { AccessUserService } from './AccessUserService';
import { NotFoundError, ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';
import { Member } from '../types';
import { pool } from '../config/database';
import { PoolClient } from 'pg';
import { AuditSource, setAuditActor, withAuditActor } from '../audit/actor';
import { AccessAuditRepository } from '../repositories/AccessAuditRepository';
import { UserRepository } from '../repositories/UserRepository';
import { AuthService } from './AuthService';
import { invalidateAccess } from '../access/accessCache';
import { MemberLeaderGuard } from './MemberLeaderGuard';
import type { ServantActor } from './ServantLeadership';

const logger = new Logger('MemberService');

export class MemberService {
  private memberRepository: MemberRepository;
  private familyRepository: FamilyRepository;
  private accessAudit: AccessAuditRepository;
  private userRepository: UserRepository;
  private authService: AuthService;
  private accessUsers: AccessUserService;
  private leaderGuard = new MemberLeaderGuard();

  constructor() {
    this.memberRepository = new MemberRepository();
    this.familyRepository = new FamilyRepository();
    this.accessAudit = new AccessAuditRepository();
    this.userRepository = new UserRepository();
    this.authService = new AuthService();
    this.accessUsers = new AccessUserService();
  }

  async getMemberById(id: number): Promise<Member & { roles?: string[], user_id?: number }> {
    const member = await this.memberRepository.findById(id);

    if (!member) {
      throw new NotFoundError('Membrul nu a fost găsit');
    }

    // Check if member has a user account and fetch their roles
    const userResult = await pool.query(
      `SELECT u.id, ARRAY_AGG(r.name) as roles
       FROM users u
       LEFT JOIN user_roles ur ON u.id = ur.user_id
       LEFT JOIN roles r ON ur.role_id = r.id
       WHERE u.member_id = $1
       GROUP BY u.id`,
      [id]
    );

    let roles: string[] = [];
    let user_id: number | undefined = undefined;

    if (userResult.rows.length > 0) {
      user_id = userResult.rows[0].id;
      roles = userResult.rows[0].roles?.filter((r: string) => r !== null) || [];
    }

    return { ...member, roles, user_id };
  }

  async getMembers(
    filters: MemberFilters,
    page = 1,
    limit = 20,
    sortBy = 'full_name',
    sortOrder: 'ASC' | 'DESC' = 'ASC',
    includeRoles = false
  ) {
    const pagination: PaginationParams = {
      page,
      limit,
      sortBy,
      sortOrder,
    };

    const { members, total } = await this.memberRepository.findAll(
      filters,
      pagination
    );

    let membersWithRoles = members;

    // Fetch roles for all members if requested
    if (includeRoles) {
      const memberIds = members.map(m => m.id);
      let rolesMap: Map<number, string[]> = new Map();

      if (memberIds.length > 0) {
        const rolesResult = await pool.query(
          `SELECT u.member_id, ARRAY_AGG(r.name) as roles
           FROM users u
           LEFT JOIN user_roles ur ON u.id = ur.user_id
           LEFT JOIN roles r ON ur.role_id = r.id
           WHERE u.member_id = ANY($1)
           GROUP BY u.member_id`,
          [memberIds]
        );

        rolesResult.rows.forEach((row: { member_id: number; roles: string[] }) => {
          rolesMap.set(row.member_id, row.roles?.filter((r: string) => r !== null) || []);
        });
      }

      // Add roles to each member
      membersWithRoles = members.map(member => ({
        ...member,
        roles: rolesMap.get(member.id) || []
      }));
    }

    return {
      members: membersWithRoles,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async createMember(memberData: Partial<Member>, userId: number): Promise<Member> {
    this.validateMemberData(memberData);

    if (memberData.family_id) {
      const family = await this.familyRepository.findById(memberData.family_id);
      if (!family) {
        throw new ValidationError('Familia specificată nu există');
      }
    }

    const member = await withAuditActor({ userId }, client =>
      this.memberRepository.create(memberData, userId, client)
    );

    logger.info('Member created', { memberId: member.id, userId });

    return member;
  }

  async updateMember(
    id: number,
    memberData: Partial<Member>,
    userId: number,
    actor: ServantActor = { id: userId, roles: [], isAdmin: false }
  ): Promise<Member> {
    const existingMember = await this.memberRepository.findById(id);

    if (!existingMember) {
      throw new NotFoundError('Membrul nu a fost găsit');
    }

    if (memberData.family_id) {
      const family = await this.familyRepository.findById(memberData.family_id);
      if (!family) {
        throw new ValidationError('Familia specificată nu există');
      }
    }

    // A leader leaves the servants list through the servants flow, which also takes the Pastor role back
    if (memberData.is_registered_member === false && existingMember.is_registered_member) {
      await this.leaderGuard.assertCanLeaveList(id);
    }
    const changes = (next: string | null | undefined, now: string | null) =>
      typeof next === 'string' && next.trim() !== (now ?? '').trim();
    if (changes(memberData.email, existingMember.email) || changes(memberData.phone_number, existingMember.phone_number)) {
      await this.leaderGuard.assertMayChangeContact(actor, id);
    }

    // The account signs in with the member's email, so a new address moves to the account first:
    // if it is already taken, nothing is saved.
    const newEmail = memberData.email?.trim();
    if (newEmail && newEmail.toLowerCase() !== (existingMember.email ?? '').trim().toLowerCase()) {
      await this.accessUsers.syncEmailFromMember({ id: userId, isAdmin: actor.isAdmin }, id, newEmail);
    }

    const member = await withAuditActor({ userId }, client =>
      this.memberRepository.update(id, memberData, userId, client)
    );

    logger.info('Member updated', { memberId: id, userId });

    return member;
  }

  async deleteMember(id: number, userId: number): Promise<void> {
    const member = await this.memberRepository.findById(id);

    if (!member) {
      throw new NotFoundError('Membrul nu a fost găsit');
    }

    await this.leaderGuard.assertCanLeaveList(id);
    await withAuditActor({ userId }, client => this.memberRepository.softDelete(id, userId, client));

    logger.info('Member deleted', { memberId: id, userId });
  }

  async getFamilyMembers(familyId: number): Promise<Member[]> {
    const family = await this.familyRepository.findById(familyId);

    if (!family) {
      throw new NotFoundError('Familia nu a fost găsită');
    }

    return this.memberRepository.findByFamilyId(familyId);
  }

  private validateMemberData(data: Partial<Member>): void {
    if (!data.first_name || data.first_name.trim().length === 0) {
      throw new ValidationError('Prenumele este obligatoriu');
    }

    if (!data.last_name || data.last_name.trim().length === 0) {
      throw new ValidationError('Numele de familie este obligatoriu');
    }

    if (!data.birth_date) {
      throw new ValidationError('Data nașterii este obligatorie');
    }

    if (!data.gender || !['M', 'F'].includes(data.gender)) {
      throw new ValidationError('Genul trebuie să fie M sau F');
    }

    if (data.email && data.email.trim().length > 0 && !this.isValidEmail(data.email)) {
      throw new ValidationError('Email invalid');
    }
  }

  private isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  async promoteMember(
    memberId: number,
    userId: number,
    memberSince?: string,
    memberMethod?: 'B' | 'T',
    baptismDate?: string
  ): Promise<Member> {
    const member = await this.memberRepository.findById(memberId);

    if (!member) {
      throw new NotFoundError('Membru nu a fost găsit');
    }

    if (member.is_registered_member) {
      throw new ValidationError('Membrul este deja înregistrat');
    }

    // Update member to registered status
    const updateData: Partial<Member> = {
      is_registered_member: true,
    };

    // Set member_since to provided value, or today if not already set
    if (memberSince) {
      updateData.member_since = new Date(memberSince);
    } else if (!member.member_since) {
      updateData.member_since = new Date();
    }

    // Update member_method if provided
    if (memberMethod) {
      updateData.member_method = memberMethod;
    }

    // Update baptism_date if provided
    if (baptismDate) {
      updateData.baptism_date = baptismDate;
    }

    const updatedMember = await withAuditActor({ userId }, client =>
      this.memberRepository.update(memberId, updateData, userId, client)
    );

    logger.info('Member promoted to registered', { memberId, userId, memberSince, memberMethod });

    return updatedMember;
  }

  /**
   * Cascade transfer to dependent family members
   * Called when a member is transferred - automatically transfers their dependents
   * if this member is the last/only active registered parent
   */
  private async cascadeTransferToDependents(
    client: PoolClient,
    memberId: number,
    transferToChurch: string | undefined,
    userId: number
  ): Promise<void> {
    // Find all families this member belongs to
    const familiesResult = await client.query(
      `SELECT DISTINCT family_id
       FROM family_relationships
       WHERE member_id = $1`,
      [memberId]
    );

    for (const familyRow of familiesResult.rows) {
      const familyId = familyRow.family_id;

      // Get all registered, active members (potential parents) in this family
      const activeParentsResult = await client.query(
        `SELECT DISTINCT m.id, m.full_name
         FROM members m
         WHERE m.id IN (
           -- Head of household
           SELECT head_of_household_id FROM families WHERE id = $1
           UNION
           -- Other family members
           SELECT member_id FROM family_relationships WHERE family_id = $1
         )
         AND m.is_registered_member = true
         AND m.member_status = 'active'
         AND m.deleted = false
         AND m.id != $2`, // Exclude the member being transferred
        [familyId, memberId]
      );

      // If there are no other active registered parents, transfer all dependents
      if (activeParentsResult.rows.length === 0) {
        // Get all dependents (non-registered members) in this family
        const dependentsResult = await client.query(
          `SELECT m.id, m.full_name
           FROM members m
           INNER JOIN family_relationships fr ON m.id = fr.member_id
           WHERE fr.family_id = $1
           AND m.is_registered_member = false
           AND m.member_status = 'active'
           AND m.deleted = false`,
          [familyId]
        );

        // Transfer each dependent
        for (const dependent of dependentsResult.rows) {
          await this.memberRepository.updateMemberStatus(
            dependent.id,
            'transfer',
            {
              reasonForLeaving: `Transfer automat - părintele ${memberId} transferat`,
              transferToChurch: transferToChurch || null,
              notes: `Transferat automat deoarece nu mai există părinți activi în familie`,
            },
            userId,
            client
          );

          logger.info('Dependent member automatically transferred', {
            dependentId: dependent.id,
            dependentName: dependent.full_name,
            parentId: memberId,
            familyId,
          });
        }

        logger.info('Cascade transfer completed for family', {
          familyId,
          memberId,
          dependentsTransferred: dependentsResult.rows.length,
        });
      } else {
        logger.info('Other active parents exist, skipping cascade transfer', {
          familyId,
          memberId,
          activeParentsCount: activeParentsResult.rows.length,
        });
      }
    }
  }

  /**
   * Update member status (replaces moveToFormerMembers functionality)
   */
  async updateMemberStatus(
    memberId: number,
    status: string,
    reason: string,
    transferToChurch: string | undefined,
    notes: string | undefined,
    userId: number,
    source?: AuditSource
  ): Promise<Member> {
    const member = await this.memberRepository.findById(memberId);

    if (!member) {
      throw new NotFoundError('Membru nu a fost găsit');
    }

    // Validate status
    const validStatuses = ['active', 'transfer', 'excluded', 'deceased', 'manual'];
    if (!validStatuses.includes(status)) {
      throw new ValidationError('Status invalid');
    }

    const blockedAccounts: number[] = [];
    const reactivatedAccounts: number[] = [];

    const result = await withAuditActor({ userId, source }, async client => {
      // Block user account if changing to non-active status
      if (status !== 'active') {
        const blocked = await client.query(
          'UPDATE users SET is_active = false WHERE member_id = $1 AND is_active = true RETURNING id',
          [memberId]
        );

        for (const account of blocked.rows) {
          blockedAccounts.push(account.id);
          await this.accessAudit.insert(client, {
            actorUserId: userId, action: 'user_deactivated', targetUserId: account.id,
            details: { memberStatus: status },
          });
          logger.info('User account blocked for non-active member', { accountUserId: account.id, memberId, status });
        }
      }

      // Update member status using repository
      const updatedMember = await this.memberRepository.updateMemberStatus(
        memberId,
        status as any,
        {
          reasonForLeaving: reason,
          transferToChurch,
          notes,
        },
        userId,
        client
      );

      if (status === 'active' && member.member_status !== 'active') {
        const reactivated = await client.query(
          'UPDATE users SET is_active = true WHERE member_id = $1 AND is_active = false RETURNING id',
          [memberId]
        );

        for (const account of reactivated.rows) {
          reactivatedAccounts.push(account.id);
          await this.accessAudit.insert(client, {
            actorUserId: userId, action: 'user_reactivated', targetUserId: account.id,
            details: { memberStatus: status },
          });
          logger.info('User account reactivated for active member', { accountUserId: account.id, memberId });
        }
      }

      logger.info('Member status updated', { memberId, status, reason, userId });

      // If status is 'transfer', cascade to dependents
      if (status === 'transfer') {
        await setAuditActor(client, { userId, source: 'cascade_transfer' });
        await this.cascadeTransferToDependents(client, memberId, transferToChurch, userId);
      }

      return updatedMember;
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
}
