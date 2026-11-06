import { pool } from '../config/database';
import { Committee, CommitteeWithMembers, CommitteeMember, CommitteeHistory, CommitteeStatus, CommitteeRole } from '../types';

export interface CommitteeFilters {
  status?: CommitteeStatus;
}

export class CommitteeRepository {
  async findAll(filters: CommitteeFilters = {}): Promise<Committee[]> {
    let query = 'SELECT * FROM committees WHERE 1=1';
    const params: any[] = [];

    if (filters.status) {
      params.push(filters.status);
      query += ` AND status = $${params.length}`;
    }

    query += ' ORDER BY start_date DESC, created_at DESC';

    const result = await pool.query(query, params);
    return result.rows;
  }

  async findById(id: number): Promise<Committee | null> {
    const result = await pool.query(
      'SELECT * FROM committees WHERE id = $1',
      [id]
    );
    return result.rows[0] || null;
  }

  async findByIdWithMembers(id: number): Promise<CommitteeWithMembers | null> {
    const committee = await this.findById(id);
    if (!committee) return null;

    const membersResult = await pool.query(
      `SELECT
        cm.*,
        m.first_name as member_first_name,
        m.last_name as member_last_name,
        m.email as member_email,
        m.phone_number as member_phone,
        cr.label as role_label
      FROM committee_members cm
      JOIN members m ON cm.member_id = m.id
      JOIN committee_roles cr ON cr.key = cm.role
      WHERE cm.committee_id = $1
      ORDER BY cr.sort_order, LOWER(cr.label), m.last_name, m.first_name`,
      [id]
    );

    return {
      ...committee,
      members: membersResult.rows,
    };
  }

  async findActiveCommittee(): Promise<CommitteeWithMembers | null> {
    const result = await pool.query(
      'SELECT * FROM committees WHERE status = $1 LIMIT 1',
      ['active']
    );

    if (result.rows.length === 0) return null;

    return this.findByIdWithMembers(result.rows[0].id);
  }

  async create(committeeData: Partial<Committee>, userId: number): Promise<Committee> {
    const {
      name,
      version = 1,
      start_date,
      end_date,
      status = 'active',
      election_date,
      parent_committee_id,
      notes,
    } = committeeData;

    const result = await pool.query(
      `INSERT INTO committees (
        name, version, start_date, end_date, status, election_date,
        parent_committee_id, notes, created_by, updated_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *`,
      [name, version, start_date, end_date, status, election_date, parent_committee_id, notes, userId, userId]
    );

    const committee = result.rows[0];

    // Log history
    await this.logHistory(
      committee.id,
      'created',
      `Comitetul "${committee.name}" a fost creat`,
      userId
    );

    return committee;
  }

  async update(id: number, committeeData: Partial<Committee>, userId: number): Promise<Committee> {
    const existing = await this.findById(id);
    if (!existing) {
      throw new Error('Committee not found');
    }

    const {
      name,
      start_date,
      end_date,
      status,
      election_date,
      notes,
    } = committeeData;

    const result = await pool.query(
      `UPDATE committees
      SET name = COALESCE($1, name),
          start_date = COALESCE($2, start_date),
          end_date = COALESCE($3, end_date),
          status = COALESCE($4, status),
          election_date = COALESCE($5, election_date),
          notes = COALESCE($6, notes),
          updated_by = $7,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $8
      RETURNING *`,
      [name, start_date, end_date, status, election_date, notes, userId, id]
    );

    // Log status changes
    if (status && status !== existing.status) {
      await this.logHistory(
        id,
        'status_changed',
        `Status schimbat de la "${existing.status}" la "${status}"`,
        userId
      );
    }

    return result.rows[0];
  }

  async delete(id: number): Promise<void> {
    await pool.query('DELETE FROM committees WHERE id = $1', [id]);
  }

  async createVersion(parentCommitteeId: number, newCommitteeData: Partial<Committee>, userId: number): Promise<Committee> {
    const parent = await this.findById(parentCommitteeId);
    if (!parent) {
      throw new Error('Parent committee not found');
    }

    // Set parent committee as expired
    await this.update(parentCommitteeId, { status: 'expired', end_date: new Date() }, userId);

    // Create new committee version
    const newVersion = parent.version + 1;
    const committee = await this.create(
      {
        ...newCommitteeData,
        version: newVersion,
        parent_committee_id: parentCommitteeId,
        status: 'active',
      },
      userId
    );

    await this.logHistory(
      committee.id,
      'version_created',
      `Versiunea ${newVersion} creată din comitetul "${parent.name}"`,
      userId
    );

    return committee;
  }

  async addMember(committeeId: number, memberId: number, role: CommitteeRole, userId: number): Promise<CommitteeMember> {
    const result = await pool.query(
      `INSERT INTO committee_members (committee_id, member_id, role)
      VALUES ($1, $2, $3)
      RETURNING *`,
      [committeeId, memberId, role]
    );

    const member = result.rows[0];

    // Get member name for history
    const memberResult = await pool.query(
      'SELECT first_name, last_name FROM members WHERE id = $1',
      [memberId]
    );
    const memberName = `${memberResult.rows[0].first_name} ${memberResult.rows[0].last_name}`;

    await this.logHistory(
      committeeId,
      'member_added',
      `${memberName} adăugat cu rolul "${await this.roleLabel(role)}"`,
      userId
    );

    return member;
  }

  async removeMember(committeeId: number, memberId: number, userId: number): Promise<void> {
    // Get member name for history
    const memberResult = await pool.query(
      'SELECT first_name, last_name FROM members WHERE id = $1',
      [memberId]
    );
    const memberName = `${memberResult.rows[0].first_name} ${memberResult.rows[0].last_name}`;

    await pool.query(
      'DELETE FROM committee_members WHERE committee_id = $1 AND member_id = $2',
      [committeeId, memberId]
    );

    await this.logHistory(
      committeeId,
      'member_removed',
      `${memberName} șters din comitet`,
      userId
    );
  }

  async updateMemberRole(committeeId: number, memberId: number, newRole: CommitteeRole, userId: number): Promise<CommitteeMember> {
    // Get old role for history
    const oldRoleResult = await pool.query(
      'SELECT role FROM committee_members WHERE committee_id = $1 AND member_id = $2',
      [committeeId, memberId]
    );
    const oldRole = oldRoleResult.rows[0]?.role;

    const result = await pool.query(
      `UPDATE committee_members
      SET role = $1
      WHERE committee_id = $2 AND member_id = $3
      RETURNING *`,
      [newRole, committeeId, memberId]
    );

    // Get member name for history
    const memberResult = await pool.query(
      'SELECT first_name, last_name FROM members WHERE id = $1',
      [memberId]
    );
    const memberName = `${memberResult.rows[0].first_name} ${memberResult.rows[0].last_name}`;

    await this.logHistory(
      committeeId,
      'role_changed',
      `Rolul lui ${memberName} schimbat de la "${await this.roleLabel(oldRole)}" la "${await this.roleLabel(newRole)}"`,
      userId
    );

    return result.rows[0];
  }

  /** The label people read for a role key (the key itself if the role is gone) */
  private async roleLabel(key: string | undefined): Promise<string> {
    if (!key) return '';
    const result = await pool.query('SELECT label FROM committee_roles WHERE key = $1', [key]);
    return result.rows[0]?.label ?? key;
  }

  async getHistory(committeeId: number): Promise<CommitteeHistory[]> {
    const result = await pool.query(
      `SELECT
        ch.*,
        u.email as changed_by_email
      FROM committee_history ch
      LEFT JOIN users u ON ch.changed_by = u.id
      WHERE ch.committee_id = $1
      ORDER BY ch.created_at DESC`,
      [committeeId]
    );
    return result.rows;
  }

  async logHistory(committeeId: number, actionType: string, description: string, userId: number): Promise<void> {
    await pool.query(
      `INSERT INTO committee_history (committee_id, action_type, description, changed_by)
      VALUES ($1, $2, $3, $4)`,
      [committeeId, actionType, description, userId]
    );
  }

  async getMemberCommittees(memberId: number): Promise<Committee[]> {
    const result = await pool.query(
      `SELECT c.*
      FROM committees c
      JOIN committee_members cm ON c.id = cm.committee_id
      WHERE cm.member_id = $1
      ORDER BY c.start_date DESC`,
      [memberId]
    );
    return result.rows;
  }
}
