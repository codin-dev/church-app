import { pool } from '../config/database';
import { Family, FamilyWithStats, FamilyWithRelationships } from '../types';
import { PoolClient } from 'pg';

export class FamilyRepository {
  async findById(id: number): Promise<Family | null> {
    const result = await pool.query(
      'SELECT * FROM families WHERE id = $1',
      [id]
    );
    return result.rows[0] || null;
  }

  async findAll(): Promise<Family[]> {
    const result = await pool.query(
      'SELECT * FROM families ORDER BY family_name ASC'
    );
    return result.rows;
  }

  async create(familyName: string, client: PoolClient): Promise<Family> {
    const result = await client.query(
      `INSERT INTO families (family_name)
       VALUES ($1)
       RETURNING *`,
      [familyName]
    );
    return result.rows[0];
  }

  async createWithHead(familyName: string, headOfHouseholdId: number, client: PoolClient): Promise<Family> {
    const result = await client.query(
      `INSERT INTO families (family_name, head_of_household_id)
       VALUES ($1, $2)
       RETURNING *`,
      [familyName, headOfHouseholdId]
    );
    return result.rows[0];
  }

  async update(id: number, familyName: string, client: PoolClient): Promise<Family> {
    const result = await client.query(
      `UPDATE families
       SET family_name = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING *`,
      [familyName, id]
    );
    return result.rows[0];
  }

  async updateHeadOfHousehold(familyId: number, headId: number, client: PoolClient): Promise<void> {
    await client.query(
      `UPDATE families
       SET head_of_household_id = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [headId, familyId]
    );
  }

  async updateMarriageDate(familyId: number, marriageDate: string | null, client: PoolClient): Promise<void> {
    await client.query(
      `UPDATE families
       SET marriage_date = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [marriageDate, familyId]
    );
  }

  async delete(id: number, client: PoolClient): Promise<void> {
    await client.query('DELETE FROM families WHERE id = $1', [id]);
  }

  async getMembersCount(familyId: number): Promise<number> {
    const result = await pool.query(
      `SELECT COUNT(DISTINCT member_id) as count FROM family_relationships
       WHERE family_id = $1`,
      [familyId]
    );
    return parseInt(result.rows[0].count);
  }

  async getFamilyWithRelationships(familyId: number): Promise<FamilyWithRelationships | null> {
    // Get family
    const familyResult = await pool.query(
      'SELECT * FROM families WHERE id = $1',
      [familyId]
    );

    if (familyResult.rows.length === 0) {
      return null;
    }

    const family = familyResult.rows[0];

    // Get all members with their relationship type
    // Include both members from family_relationships AND head of household
    const membersResult = await pool.query(
      `SELECT DISTINCT ON (m.id)
              m.*,
              CASE
                WHEN f.head_of_household_id = m.id THEN 'head'
                WHEN fr_spouse.relationship_type = 'spouse' THEN 'spouse'
                ELSE 'child'
              END as relationship_type
       FROM families f
       INNER JOIN members m ON (m.id = f.head_of_household_id OR m.id IN (
         SELECT member_id FROM family_relationships WHERE family_id = $1
       ))
       LEFT JOIN family_relationships fr_spouse ON
         fr_spouse.family_id = $1 AND
         fr_spouse.member_id = m.id AND
         fr_spouse.relationship_type = 'spouse'
       WHERE f.id = $1 AND m.deleted = false
       ORDER BY m.id, m.birth_date ASC`,
      [familyId]
    );

    const members = membersResult.rows;

    // Get all relationships
    const relationshipsResult = await pool.query(
      `SELECT * FROM family_relationships
       WHERE family_id = $1
       ORDER BY created_at ASC`,
      [familyId]
    );

    // Get head of household
    let headOfHousehold = null;
    if (family.head_of_household_id) {
      const headResult = await pool.query(
        'SELECT * FROM members WHERE id = $1 AND deleted = false',
        [family.head_of_household_id]
      );
      headOfHousehold = headResult.rows[0] || null;
    }

    return {
      family,
      members,
      relationships: relationshipsResult.rows,
      headOfHousehold,
    };
  }

  async getAllFamiliesWithStats(): Promise<FamilyWithStats[]> {
    const result = await pool.query(
      `SELECT
        f.id,
        f.family_name,
        f.head_of_household_id,
        m.full_name as head_name,
        COUNT(DISTINCT fm.id) as member_count,
        f.created_at,
        f.updated_at
       FROM families f
       LEFT JOIN members m ON f.head_of_household_id = m.id AND m.deleted = false
       LEFT JOIN family_relationships fr ON fr.family_id = f.id
       LEFT JOIN members fm ON fr.member_id = fm.id
         AND fm.deleted = false
         AND fm.member_status = 'active'
       GROUP BY f.id, f.family_name, f.head_of_household_id, m.full_name, f.created_at, f.updated_at
       ORDER BY f.family_name ASC`
    );

    return result.rows.map(row => ({
      ...row,
      member_count: parseInt(row.member_count),
    }));
  }
}
