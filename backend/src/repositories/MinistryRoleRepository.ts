import { pool } from '../config/database';
import { PoolClient } from 'pg';
import { withAuditActor } from '../audit/actor';

export interface MinistryRole {
  id: number;
  name: string;
  description: string | null;
  created_at: Date;
}

export interface MemberMinistryRole {
  id: number;
  member_id: number;
  ministry_role_id: number;
  created_at: Date;
}

export interface MemberWithMinistryRole {
  id: number;
  first_name: string;
  last_name: string;
  full_name: string;
}

export class MinistryRoleRepository {
  async findAll(): Promise<MinistryRole[]> {
    const result = await pool.query(
      'SELECT * FROM ministry_roles ORDER BY name'
    );
    return result.rows;
  }

  async findMemberRoles(memberId: number): Promise<MinistryRole[]> {
    const result = await pool.query(
      `SELECT mr.*
       FROM ministry_roles mr
       JOIN member_ministry_roles mmr ON mr.id = mmr.ministry_role_id
       WHERE mmr.member_id = $1
       ORDER BY mr.name`,
      [memberId]
    );
    return result.rows;
  }

  async setMemberRoles(memberId: number, roleIds: number[], actorId: number): Promise<void> {
    await withAuditActor({ userId: actorId }, async client => {
      const before = await this.roleNames(client, memberId);

      // Delete all existing roles for this member
      await client.query(
        'DELETE FROM member_ministry_roles WHERE member_id = $1',
        [memberId]
      );

      // Insert new roles
      for (const roleId of roleIds) {
        await client.query(
          'INSERT INTO member_ministry_roles (member_id, ministry_role_id) VALUES ($1, $2)',
          [memberId, roleId]
        );
      }

      // The list is replaced wholesale, so the change is recorded once: the list before and after
      const after = await this.roleNames(client, memberId);
      if (before !== after) {
        await client.query(
          `SELECT audit_record('member', $1, $1, 'updated', $2)`,
          [memberId, JSON.stringify({ ministry_roles: { from: before || null, to: after || null } })]
        );
      }
    });
  }

  private async roleNames(client: PoolClient, memberId: number): Promise<string> {
    const result = await client.query(
      `SELECT mr.name FROM ministry_roles mr
       JOIN member_ministry_roles mmr ON mr.id = mmr.ministry_role_id
       WHERE mmr.member_id = $1
       ORDER BY mr.name`,
      [memberId]
    );
    return result.rows.map(row => row.name).join(', ');
  }

  async findMembersByRole(roleId: number): Promise<MemberWithMinistryRole[]> {
    const result = await pool.query(
      `SELECT m.id, m.first_name, m.last_name, m.full_name
       FROM members m
       JOIN member_ministry_roles mmr ON m.id = mmr.member_id
       WHERE mmr.ministry_role_id = $1
         AND m.gender = 'M'
         AND m.member_status = 'active'
         AND m.deleted = false
       ORDER BY m.full_name`,
      [roleId]
    );
    return result.rows;
  }
}
