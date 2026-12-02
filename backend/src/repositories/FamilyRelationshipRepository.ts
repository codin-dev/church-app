import { pool } from '../config/database';
import { FamilyRelationship } from '../types';
import { PoolClient } from 'pg';

export class FamilyRelationshipRepository {
  async addSpouseRelationship(
    familyId: number,
    memberId: number,
    spouseMemberId: number | null,
    nonMemberSpouseName: string | null,
    isAlive: boolean,
    client: PoolClient
  ): Promise<FamilyRelationship> {

    const result = await client.query(
      `INSERT INTO family_relationships (
        family_id,
        member_id,
        relationship_type,
        related_member_id,
        non_member_spouse_name,
        non_member_spouse_is_alive
      ) VALUES ($1, $2, 'spouse', $3, $4, $5)
      RETURNING *`,
      [familyId, memberId, spouseMemberId, nonMemberSpouseName, isAlive]
    );

    return result.rows[0];
  }

  /**
   * Records the name of the member's spouse who is not a church member, replacing the name
   * stored before. An empty name removes it.
   */
  async setNonMemberSpouseName(
    familyId: number,
    memberId: number,
    name: string | null,
    client: PoolClient
  ): Promise<void> {
    if (!name) {
      await this.removeNonMemberSpouse(familyId, memberId, client);
      return;
    }
    const updated = await client.query(
      `UPDATE family_relationships
       SET non_member_spouse_name = $3, updated_at = CURRENT_TIMESTAMP
       WHERE family_id = $1 AND member_id = $2
       AND relationship_type = 'spouse' AND related_member_id IS NULL`,
      [familyId, memberId, name]
    );
    if (updated.rowCount === 0) {
      await this.addSpouseRelationship(familyId, memberId, null, name, true, client);
    }
  }

  async removeNonMemberSpouse(familyId: number, memberId: number, client: PoolClient): Promise<void> {
    await client.query(
      `DELETE FROM family_relationships
       WHERE family_id = $1 AND member_id = $2
       AND relationship_type = 'spouse' AND related_member_id IS NULL`,
      [familyId, memberId]
    );
  }

  /** True when the member's spouse in this family is a church member. */
  async hasMemberSpouse(familyId: number, memberId: number): Promise<boolean> {
    const result = await pool.query(
      `SELECT 1 FROM family_relationships
       WHERE family_id = $1 AND relationship_type = 'spouse'
       AND related_member_id IS NOT NULL
       AND (member_id = $2 OR related_member_id = $2)
       LIMIT 1`,
      [familyId, memberId]
    );
    return result.rows.length > 0;
  }

  async addParentChildRelationship(
    familyId: number,
    parentId: number,
    childId: number,
    client: PoolClient
  ): Promise<void> {

    // Add parent -> child relationship
    await client.query(
      `INSERT INTO family_relationships (
        family_id,
        member_id,
        relationship_type,
        related_member_id
      ) VALUES ($1, $2, 'child', $3)
      ON CONFLICT DO NOTHING`,
      [familyId, parentId, childId]
    );

    // Add child -> parent relationship
    await client.query(
      `INSERT INTO family_relationships (
        family_id,
        member_id,
        relationship_type,
        related_member_id
      ) VALUES ($1, $2, 'parent', $3)
      ON CONFLICT DO NOTHING`,
      [familyId, childId, parentId]
    );
  }

  async removeRelationship(relationshipId: number, client: PoolClient): Promise<void> {
    await client.query(
      'DELETE FROM family_relationships WHERE id = $1',
      [relationshipId]
    );
  }

  /** Only this family's links: the member keeps their place in any other family. */
  async removeMemberFromFamily(familyId: number, memberId: number, client: PoolClient): Promise<void> {
    await client.query(
      'DELETE FROM family_relationships WHERE family_id = $1 AND (member_id = $2 OR related_member_id = $2)',
      [familyId, memberId]
    );
  }

  async getRelationshipsByFamily(familyId: number): Promise<FamilyRelationship[]> {
    const result = await pool.query(
      `SELECT * FROM family_relationships
       WHERE family_id = $1
       ORDER BY created_at ASC`,
      [familyId]
    );
    return result.rows;
  }

  async getRelationshipsByMember(memberId: number): Promise<FamilyRelationship[]> {
    const result = await pool.query(
      `SELECT * FROM family_relationships
       WHERE member_id = $1 OR related_member_id = $1
       ORDER BY created_at ASC`,
      [memberId]
    );
    return result.rows;
  }

  async getSpouseRelationship(familyId: number, memberId: number): Promise<FamilyRelationship | null> {
    const result = await pool.query(
      `SELECT * FROM family_relationships
       WHERE family_id = $1
       AND member_id = $2
       AND relationship_type = 'spouse'
       LIMIT 1`,
      [familyId, memberId]
    );
    return result.rows[0] || null;
  }

  async validateFamilyNotEmpty(familyId: number, client?: PoolClient): Promise<boolean> {
    // A family is valid if it has at least one spouse relationship OR one parent-child relationship
    const db = client || pool;
    const result = await db.query(
      `SELECT COUNT(*) as count
       FROM family_relationships
       WHERE family_id = $1
       AND relationship_type IN ('spouse', 'child')`,
      [familyId]
    );

    return parseInt(result.rows[0].count) > 0;
  }

  async getChildrenOfMember(familyId: number, memberId: number): Promise<number[]> {
    const result = await pool.query(
      `SELECT related_member_id
       FROM family_relationships
       WHERE family_id = $1
       AND member_id = $2
       AND relationship_type = 'child'
       AND related_member_id IS NOT NULL`,
      [familyId, memberId]
    );
    return result.rows.map(row => row.related_member_id);
  }

  /** The member's children from every family they belong to, oldest first. */
  async getChildrenDetailsOfMember(memberId: number): Promise<
    { first_name: string; last_name: string; gender: string; birth_date: Date | null }[]
  > {
    // Explicit parent -> child links, plus the children of the families the member heads or is a
    // spouse in: imported children are only tied to the family, with no parent recorded.
    // As on the family page, anyone there who is not the head or a spouse is a child,
    // except a parent of the couple (imported with a 'parent' row and no related member).
    const result = await pool.query(
      `SELECT DISTINCT m.id, m.first_name, m.last_name, m.gender, m.birth_date
       FROM members m
       WHERE m.deleted = false
       AND m.id <> $1
       AND (
         m.id IN (
           SELECT related_member_id FROM family_relationships
           WHERE member_id = $1 AND relationship_type = 'child'
         )
         OR m.id IN (
           SELECT fr.member_id
           FROM family_relationships fr
           JOIN families f ON f.id = fr.family_id
           WHERE (f.head_of_household_id = $1 OR EXISTS (
             SELECT 1 FROM family_relationships own
             WHERE own.family_id = f.id AND own.member_id = $1 AND own.relationship_type = 'spouse'
           ))
           AND fr.member_id IS DISTINCT FROM f.head_of_household_id
           AND NOT EXISTS (
             SELECT 1 FROM family_relationships other
             WHERE other.family_id = f.id AND other.member_id = fr.member_id
             AND (other.relationship_type = 'spouse'
               OR (other.relationship_type = 'parent' AND other.related_member_id IS NULL))
           )
         )
       )
       ORDER BY m.birth_date ASC NULLS LAST, m.id ASC`,
      [memberId]
    );
    return result.rows;
  }

  /** Name of the spouse recorded in the member's family, when there is one. */
  async getSpouseNameOfMember(memberId: number): Promise<string | null> {
    // A spouse row is stored once, from either side; a spouse who is not a member has only a name
    const result = await pool.query(
      `SELECT COALESCE(m.last_name || ' ' || m.first_name, fr.non_member_spouse_name) AS name
       FROM family_relationships fr
       LEFT JOIN members m
         ON m.id = CASE WHEN fr.member_id = $1 THEN fr.related_member_id ELSE fr.member_id END
         AND m.deleted = false
       WHERE fr.relationship_type = 'spouse'
       AND (fr.member_id = $1 OR fr.related_member_id = $1)
       AND COALESCE(m.last_name || ' ' || m.first_name, fr.non_member_spouse_name) IS NOT NULL
       ORDER BY (m.id IS NULL), fr.id
       LIMIT 1`,
      [memberId]
    );
    return result.rows[0]?.name ?? null;
  }

  async getParentsOfMember(familyId: number, memberId: number): Promise<number[]> {
    const result = await pool.query(
      `SELECT related_member_id
       FROM family_relationships
       WHERE family_id = $1
       AND member_id = $2
       AND relationship_type = 'parent'
       AND related_member_id IS NOT NULL`,
      [familyId, memberId]
    );
    return result.rows.map(row => row.related_member_id);
  }

  /**
   * Get all family IDs that a member belongs to
   * A member can belong to multiple families (as child in parent family, as head/spouse in own family)
   */
  async getFamilyIdsByMember(memberId: number): Promise<number[]> {
    const result = await pool.query(
      `SELECT DISTINCT family_id FROM family_relationships
       WHERE member_id = $1 OR related_member_id = $1
       ORDER BY family_id ASC`,
      [memberId]
    );
    return result.rows.map(row => row.family_id);
  }

  /**
   * Get the primary family ID for a member (first family they belong to)
   * Useful for backwards compatibility
   */
  async getPrimaryFamilyIdByMember(memberId: number): Promise<number | null> {
    const familyIds = await this.getFamilyIdsByMember(memberId);
    return familyIds.length > 0 ? familyIds[0] : null;
  }
}
