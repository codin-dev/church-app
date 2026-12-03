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
import { AuditSource, withAuditActor } from '../audit/actor';
import { MemberLeaderGuard } from './MemberLeaderGuard';
import type { ServantActor } from './ServantLeadership';
import { MemberTagService } from './MemberTagService';
import { MemberStatusService } from './MemberStatusService';

const logger = new Logger('MemberService');

export class MemberService {
  private memberRepository: MemberRepository;
  private familyRepository: FamilyRepository;
  private accessUsers: AccessUserService;
  private leaderGuard = new MemberLeaderGuard();
  private memberTags = new MemberTagService();

  constructor() {
    this.memberRepository = new MemberRepository();
    this.familyRepository = new FamilyRepository();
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

    // Tags are for the staff reading this list; the Profil reads a member another way
    const tags = await this.memberTags.tagsForMembers(members.map(m => m.id));
    return {
      members: membersWithRoles.map(member => ({ ...member, tags: tags.get(member.id) ?? [] })),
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
   * Update member status (replaces moveToFormerMembers functionality). Kept for callers that pass the
   * fields one by one; the status dialog goes through MemberStatusService with a date and family choice.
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
    return new MemberStatusService().updateMemberStatus(memberId, { status, reason, transferToChurch, notes }, userId, source);
  }
}
