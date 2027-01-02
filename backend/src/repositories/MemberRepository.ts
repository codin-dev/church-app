import { Pool, PoolClient } from 'pg';
import { pool } from '../config/database';
import { Member, MemberStatus, MemberStatusHistoryEntry } from '../types';
import { buildDiacriticRegex } from '../utils/stringUtils';
import { sortColumn, sortDirection } from '../utils/sqlSort';

export interface MemberFilters {
  search?: string;
  familyId?: number;
  isRegistered?: boolean;
  gender?: 'M' | 'F';
  minAge?: number;
  maxAge?: number;
  maritalStatus?: string;
  memberMethod?: 'B' | 'T';
  memberSinceFrom?: string;
  memberSinceTo?: string;
  memberStatus?: MemberStatus | 'inactive' | 'all'; // Default to 'active' if not specified
  /** Members having any of these tags */
  tagIds?: number[];
}

export interface PaginationParams {
  page: number;
  limit: number;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
}

/** What the members list may be sorted by (the members page and the reports) */
const MEMBER_SORT_COLUMNS: Record<string, string> = {
  full_name: 'full_name', phone_number: 'phone_number', email: 'email', is_registered_member: 'is_registered_member',
  birth_date: 'birth_date', member_since: 'member_since', created_at: 'created_at',
};

/** Writes require the caller's transaction (see withAuditActor) so the audit trigger knows who is acting. */
type Db = Pool | PoolClient;

export class MemberRepository {
  async findById(id: number, db: Db = pool): Promise<Member | null> {
    const result = await db.query(
      `SELECT m.*,
              (SELECT fr.family_id
               FROM family_relationships fr
               WHERE fr.member_id = m.id
               LIMIT 1) as family_id
       FROM members m
       WHERE m.id = $1 AND m.deleted = false`,
      [id]
    );
    return result.rows[0] || null;
  }

  /** Like findById, but a deleted member is found too (to take them off the servants list) */
  async findByIdIncludingDeleted(id: number, db: Db = pool): Promise<Member | null> {
    const result = await db.query('SELECT m.* FROM members m WHERE m.id = $1', [id]);
    return result.rows[0] || null;
  }

  async findByUserId(userId: number): Promise<Member | null> {
    const result = await pool.query(
      `SELECT m.*,
              (SELECT fr.family_id
               FROM family_relationships fr
               WHERE fr.member_id = m.id
               LIMIT 1) as family_id
       FROM members m
       JOIN users u ON u.member_id = m.id
       WHERE u.id = $1 AND m.deleted = false`,
      [userId]
    );
    return result.rows[0] || null;
  }

  async findByPhoneNumber(
    phoneNumber: string
  ): Promise<{ members: Member[]; }> {
    const conditions: string[] = ['deleted = false'];
    const params: unknown[] = [];
    let paramIndex = 1;


    const memberStatus = 'active';

    conditions.push(`member_status = $${paramIndex}`);
    params.push(memberStatus);
    paramIndex++;

    const regexParam = buildDiacriticRegex(phoneNumber);

    conditions.push(
      `(phone_number ~* $${paramIndex})`
    );
    params.push(regexParam);
    paramIndex++;



    const whereClause = conditions.length > 0
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    const result = await pool.query(
      `SELECT * FROM members
       ${whereClause}
       LIMIT $${paramIndex}`
      , [...params, 2]
    );

    return {
      members: result.rows
    };
  }

  async findAll(
    filters: MemberFilters,
    pagination: PaginationParams
  ): Promise<{ members: Member[]; total: number }> {
    const conditions: string[] = ['deleted = false'];
    const params: unknown[] = [];
    let paramIndex = 1;

    // Default to showing only 'active' members unless explicitly specified
    const memberStatus = filters.memberStatus ?? 'active';
    if (memberStatus === 'inactive') {
      conditions.push("member_status != 'active'");
    } else if (memberStatus !== 'all') {
      conditions.push(`member_status = $${paramIndex}`);
      params.push(memberStatus);
      paramIndex++;
    }

    if (filters.search) {
      const regexPattern = buildDiacriticRegex(filters.search);
      conditions.push(
        `(full_name ~* $${paramIndex} OR email ~* $${paramIndex} OR phone_number ~* $${paramIndex})`
      );
      params.push(regexPattern); // Note: ~* naturally checks anywhere in string unless anchored with ^ and $
      paramIndex++;
    }

    if (filters.familyId !== undefined) {
      conditions.push(`family_id = $${paramIndex}`);
      params.push(filters.familyId);
      paramIndex++;
    }

    if (filters.isRegistered !== undefined) {
      conditions.push(`is_registered_member = $${paramIndex}`);
      params.push(filters.isRegistered);
      paramIndex++;
    }

    if (filters.gender) {
      conditions.push(`gender = $${paramIndex}`);
      params.push(filters.gender);
      paramIndex++;
    }

    if (filters.maritalStatus) {
      conditions.push(`marital_status = $${paramIndex}`);
      params.push(filters.maritalStatus);
      paramIndex++;
    }

    if (filters.memberMethod) {
      conditions.push(`member_method = $${paramIndex}`);
      params.push(filters.memberMethod);
      paramIndex++;
    }

    if (filters.minAge || filters.maxAge) {
      if (filters.minAge) {
        conditions.push(
          `birth_date <= CURRENT_DATE - INTERVAL '${filters.minAge} years'`
        );
      }
      if (filters.maxAge) {
        conditions.push(
          `birth_date >= CURRENT_DATE - INTERVAL '${filters.maxAge} years'`
        );
      }
    }

    if (filters.memberSinceFrom) {
      conditions.push(`member_since >= $${paramIndex}`);
      params.push(filters.memberSinceFrom);
      paramIndex++;
    }

    if (filters.memberSinceTo) {
      conditions.push(`member_since <= $${paramIndex}`);
      params.push(filters.memberSinceTo);
      paramIndex++;
    }

    if (filters.tagIds && filters.tagIds.length > 0) {
      conditions.push(
        `EXISTS (SELECT 1 FROM member_tag_assignments a WHERE a.member_id = members.id AND a.tag_id = ANY($${paramIndex}::int[]))`
      );
      params.push(filters.tagIds);
      paramIndex++;
    }

    const whereClause = conditions.length > 0
      ? `WHERE ${conditions.join(' AND ')}`
      : '';

    const countResult = await pool.query(
      `SELECT COUNT(*) as total FROM members ${whereClause}`,
      params
    );
    const total = parseInt(countResult.rows[0].total);

    const sortBy = sortColumn(pagination.sortBy, MEMBER_SORT_COLUMNS, 'full_name');
    const sortOrder = sortDirection(pagination.sortOrder, 'ASC');
    const offset = (pagination.page - 1) * pagination.limit;

    const result = await pool.query(
      `SELECT * FROM members
       ${whereClause}
       ORDER BY ${sortBy} ${sortOrder}
       LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
      [...params, pagination.limit, offset]
    );

    return {
      members: result.rows,
      total,
    };
  }

  async create(memberData: Partial<Member>, userId: number, db: Db): Promise<Member> {
    const {
      first_name,
      last_name,
      birth_date,
      gender,
      marital_status = 'S',
      spouse_name,
      spouse_religion,
      email,
      phone_number,
      baptised_by,
      baptism_church,
      baptism_date,
      member_since,
      member_method,
      address_city,
      address_street,
      address_street_no,
      address_block_no,
      address_stairway,
      address_floor,
      address_appartment_no,
      notes,
      is_registered_member = false,
    } = memberData;

    const full_name = `${last_name} ${first_name}`;

    const result = await db.query(
      `INSERT INTO members (
        first_name, last_name, full_name, birth_date, gender, marital_status,
        spouse_name, spouse_religion, email, phone_number,
        baptised_by, baptism_church, baptism_date, member_since, member_method,
        address_city, address_street, address_street_no, address_block_no,
        address_stairway, address_floor, address_appartment_no, notes,
        is_registered_member, created_by, updated_by
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
        $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26
      ) RETURNING *`,
      [
        first_name, last_name, full_name, birth_date, gender, marital_status,
        spouse_name, spouse_religion, email, phone_number,
        baptised_by, baptism_church, baptism_date, member_since, member_method,
        address_city, address_street, address_street_no, address_block_no,
        address_stairway, address_floor, address_appartment_no, notes,
        is_registered_member, userId, userId,
      ]
    );

    return result.rows[0];
  }

  async update(
    id: number,
    memberData: Partial<Member>,
    userId: number,
    db: Db
  ): Promise<Member> {
    const existingMember = await this.findById(id, db);
    if (!existingMember) {
      throw new Error('Member not found');
    }

    const full_name = memberData.first_name || memberData.last_name
      ? `${memberData.last_name || existingMember.last_name} ${memberData.first_name || existingMember.first_name}`
      : existingMember.full_name;

    const result = await db.query(
      `UPDATE members SET
        first_name = COALESCE($1, first_name),
        last_name = COALESCE($2, last_name),
        full_name = $3,
        birth_date = COALESCE($4, birth_date),
        gender = COALESCE($5, gender),
        marital_status = COALESCE($6, marital_status),
        spouse_name = COALESCE($7, spouse_name),
        spouse_religion = COALESCE($8, spouse_religion),
        email = COALESCE($9, email),
        phone_number = COALESCE($10, phone_number),
        baptised_by = COALESCE($11, baptised_by),
        baptism_church = COALESCE($12, baptism_church),
        baptism_date = COALESCE($13, baptism_date),
        member_since = COALESCE($14, member_since),
        member_method = COALESCE($15, member_method),
        address_city = COALESCE($16, address_city),
        address_street = COALESCE($17, address_street),
        address_street_no = COALESCE($18, address_street_no),
        address_block_no = COALESCE($19, address_block_no),
        address_stairway = COALESCE($20, address_stairway),
        address_floor = COALESCE($21, address_floor),
        address_appartment_no = COALESCE($22, address_appartment_no),
        notes = COALESCE($23, notes),
        is_registered_member = COALESCE($24, is_registered_member),
        updated_by = $25,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $26 AND deleted = false
      RETURNING *`,
      [
        memberData.first_name, memberData.last_name, full_name,
        memberData.birth_date, memberData.gender, memberData.marital_status,
        memberData.spouse_name, memberData.spouse_religion,
        memberData.email, memberData.phone_number, memberData.baptised_by,
        memberData.baptism_church, memberData.baptism_date, memberData.member_since,
        memberData.member_method, memberData.address_city, memberData.address_street,
        memberData.address_street_no, memberData.address_block_no, memberData.address_stairway,
        memberData.address_floor, memberData.address_appartment_no,
        memberData.notes, memberData.is_registered_member,
        userId, id,
      ]
    );

    return result.rows[0];
  }

  async softDelete(id: number, userId: number, db: Db): Promise<void> {
    await db.query(
      `UPDATE members SET deleted = true, updated_by = $2, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [id, userId]
    );
  }

  /**
   * A family as a member sees it (GET /families/my-family): who is in it and how to reach them, never the
   * church's own notes on a member (notes, reasons for leaving, transfer details)
   */
  async findFamilyForRelative(familyId: number): Promise<Partial<Member>[]> {
    const result = await pool.query(
      `SELECT DISTINCT m.id, m.first_name, m.last_name, m.full_name, m.birth_date, m.gender, m.email,
              m.phone_number, m.is_registered_member, m.member_status
       FROM members m
       INNER JOIN family_relationships fr ON m.id = fr.member_id
       WHERE fr.family_id = $1 AND m.deleted = false
       ORDER BY m.birth_date ASC`,
      [familyId]
    );
    return result.rows;
  }

  async findByFamilyId(familyId: number): Promise<Member[]> {
    const result = await pool.query(
      `SELECT DISTINCT m.* FROM members m
       INNER JOIN family_relationships fr ON m.id = fr.member_id
       WHERE fr.family_id = $1 AND m.deleted = false
       ORDER BY m.birth_date ASC`,
      [familyId]
    );
    return result.rows;
  }

  /**
   * Update member status (replaces moveToFormerMembers functionality)
   */
  async updateMemberStatus(
    memberId: number,
    status: MemberStatus,
    data: {
      reasonForLeaving: string | null;
      transferToChurch?: string | null;
      notes?: string | null;
      /** The day the change took effect (YYYY-MM-DD); today when absent */
      effectiveDate?: string | null;
    },
    userId: number,
    db: Db
  ): Promise<Member> {
    const result = await db.query(
      `UPDATE members SET
        member_status = $1,
        left_date = CASE WHEN $1::VARCHAR = 'active' THEN NULL ELSE COALESCE($7::date, CURRENT_DATE) END,
        reason_for_leaving = $2,
        transfer_to_church = $3,
        left_notes = $4,
        moved_by = $5,
        updated_by = $5,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $6 AND deleted = false
      RETURNING *`,
      [
        status,
        data.reasonForLeaving,
        data.transferToChurch || null,
        data.notes || null,
        userId,
        memberId,
        data.effectiveDate || null,
      ]
    );

    if (result.rows.length === 0) {
      throw new Error('Member not found');
    }

    await db.query(
      `INSERT INTO member_status_history (member_id, status, effective_date, reason, transfer_to_church, notes, changed_by)
       VALUES ($1, $2, COALESCE($3::date, CURRENT_DATE), $4, $5, $6, $7)`,
      [memberId, status, data.effectiveDate || null, data.reasonForLeaving || null,
        data.transferToChurch || null, data.notes || null, userId]
    );

    return result.rows[0];
  }

  /** A member's status changes, the latest first */
  async findStatusHistory(memberId: number): Promise<MemberStatusHistoryEntry[]> {
    const result = await pool.query(
      `SELECT h.id, h.status, to_char(h.effective_date, 'YYYY-MM-DD') AS effective_date, h.reason,
              h.transfer_to_church, h.notes, h.created_at, cm.full_name AS changed_by_name
       FROM member_status_history h
       LEFT JOIN users u ON u.id = h.changed_by
       LEFT JOIN members cm ON cm.id = u.member_id
       WHERE h.member_id = $1
       ORDER BY h.effective_date DESC, h.id DESC`,
      [memberId]
    );
    return result.rows;
  }

  /**
   * Find all church servants (members with church_position set)
   * Returns active registered members only
   */
  async findAllServants(leaderRole: string): Promise<any[]> {
    const result = await pool.query(
      `SELECT
        m.id,
        m.first_name,
        m.last_name,
        m.full_name,
        m.church_position,
        m.email,
        m.phone_number,
        m.gender,
        st.signs_documents,
        st.leads_church,
        u.id AS account_user_id,
        EXISTS (
          SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
          WHERE ur.user_id = u.id AND r.name = $1
        ) AS has_leader_role,
        COALESCE(u.leader_role_pending, false) AS leader_role_pending
      FROM members m
      JOIN servant_types st ON st.name = m.church_position
      LEFT JOIN LATERAL (SELECT id, leader_role_pending FROM users WHERE member_id = m.id ORDER BY id LIMIT 1) u ON true
      WHERE m.deleted = false
        AND m.is_registered_member = true
      ORDER BY st.sort_order, m.last_name, m.first_name`,
      [leaderRole]
    );

    return result.rows;
  }

  /**
   * Find eligible members for church servant roles
   * Active registered members of any gender: the servant type picked says whether it requires a man
   */
  async findEligibleForServants(): Promise<any[]> {
    const result = await pool.query(
      `SELECT
        m.id,
        m.first_name,
        m.last_name,
        m.full_name,
        m.church_position,
        m.gender
      FROM members m
      WHERE m.deleted = false
        AND m.is_registered_member = true
      ORDER BY m.last_name, m.first_name`
    );

    return result.rows;
  }

  /**
   * Update member's church position
   */
  async updateChurchPosition(
    memberId: number,
    churchPosition: string | null,
    userId: number,
    db: Db
  ): Promise<void> {
    await db.query(
      `UPDATE members
       SET church_position = $1, updated_by = $3, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [churchPosition, memberId, userId]
    );
  }

  /**
   * Create a dependent (child) member with minimal required fields
   * Inherits address from specified parent
   * Sets is_registered_member = false, member_status = 'active'
   */
  async createDependent(data: {
    first_name: string;
    last_name: string;
    birth_date: string;
    gender: string;
    parentId: number; // Parent from whom to inherit address
    userId: number; // User creating the record
  }, db: Db): Promise<any> {
    // Get parent's address
    const parentResult = await db.query(
      `SELECT
        address_city, address_street, address_street_no, address_block_no,
        address_stairway, address_floor, address_appartment_no
       FROM members
       WHERE id = $1 AND deleted = false`,
      [data.parentId]
    );

    if (parentResult.rows.length === 0) {
      throw new Error('Parent not found');
    }

    const parent = parentResult.rows[0];
    const full_name = `${data.last_name} ${data.first_name}`;

    // Create member as dependent (not registered member)
    const result = await db.query(
      `INSERT INTO members (
        first_name, last_name, full_name, birth_date, gender,
        marital_status, is_registered_member, member_status,
        address_city, address_street, address_street_no, address_block_no,
        address_stairway, address_floor, address_appartment_no,
        created_by, updated_by
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17
      ) RETURNING *`,
      [
        data.first_name,
        data.last_name,
        full_name,
        data.birth_date,
        data.gender,
        'S', // marital_status = Single
        false, // is_registered_member
        'active', // member_status
        parent.address_city,
        parent.address_street,
        parent.address_street_no,
        parent.address_block_no,
        parent.address_stairway,
        parent.address_floor,
        parent.address_appartment_no,
        data.userId,
        data.userId,
      ]
    );

    return result.rows[0];
  }
}
