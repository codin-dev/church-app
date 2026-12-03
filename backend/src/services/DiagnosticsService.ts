import { pool } from '../config/database';
import { setAuditActor } from '../audit/actor';
import { AccessAuditRepository } from '../repositories/AccessAuditRepository';
import { Logger } from '../utils/logger';
import { ValidationError, NotFoundError } from '../utils/errors';
import { MemberLeaderGuard } from './MemberLeaderGuard';
import { assertDuplicatePair } from './memberMergeGuard';

const logger = new Logger('DiagnosticsService');

export interface DuplicateFamilyGroup {
  duplicateId: string; // Unique identifier for this group of duplicates
  families: Array<{
    id: number;
    family_name: string;
    head_of_household_id: number | null;
    head_name: string | null;
    head_gender: string | null;
    member_count: number;
    spouse_id: number | null;
    spouse_name: string | null;
  }>;
  reason: string; // Why these are considered duplicates
}

export interface DuplicateMemberGroup {
  duplicateId: string;
  members: Array<{
    id: number;
    first_name: string;
    last_name: string;
    full_name: string;
    birth_date: string;
    email: string | null;
    phone_number: string | null;
    family_id: number | null;
    family_name: string | null;
    is_registered_member: boolean;
    has_user_account: boolean;
  }>;
  reason: string;
}

export interface DuplicateContactGroup {
  duplicateId: string;
  contactValue: string;
  contactType: 'email' | 'phone';
  members: Array<{
    id: number;
    first_name: string;
    last_name: string;
    full_name: string;
    email: string | null;
    phone_number: string | null;
    family_id: number | null;
    family_name: string | null;
    is_registered_member: boolean;
  }>;
  reason: string;
}

export interface EmptyFamily {
  id: number;
  family_name: string;
  head_of_household_id: number | null;
  head_name: string | null;
  total_members: number;
  inactive_members: number;
  reason: string;
}

export class DiagnosticsService {
  /**
   * Find duplicate families based on spouse relationships
   * Strategy: Find families where two members who are married to each other
   * are heads of different families
   */
  async findDuplicateFamilies(): Promise<DuplicateFamilyGroup[]> {
    try {
      const query = `
        WITH spouse_relationships AS (
          -- Find all spouse pairs (both directions)
          SELECT DISTINCT
            LEAST(fr1.member_id, fr1.related_member_id) as spouse1_id,
            GREATEST(fr1.member_id, fr1.related_member_id) as spouse2_id
          FROM family_relationships fr1
          WHERE fr1.relationship_type = 'spouse'
            AND fr1.related_member_id IS NOT NULL
        ),
        families_with_heads AS (
          SELECT
            f.id as family_id,
            f.family_name,
            f.head_of_household_id,
            m.first_name || ' ' || m.last_name as head_name,
            m.gender as head_gender,
            (
              SELECT COUNT(DISTINCT fr.member_id)
              FROM family_relationships fr
              WHERE fr.family_id = f.id
            ) as member_count
          FROM families f
          INNER JOIN members m ON f.head_of_household_id = m.id AND m.deleted = false
          WHERE f.head_of_household_id IS NOT NULL
        )
        SELECT
          sr.spouse1_id,
          sr.spouse2_id,
          m1.first_name || ' ' || m1.last_name as spouse1_name,
          m2.first_name || ' ' || m2.last_name as spouse2_name,
          f1.family_id as family1_id,
          f1.family_name as family1_name,
          f1.head_of_household_id as family1_head_id,
          f1.head_name as family1_head_name,
          f1.head_gender as family1_head_gender,
          f1.member_count as family1_member_count,
          f2.family_id as family2_id,
          f2.family_name as family2_name,
          f2.head_of_household_id as family2_head_id,
          f2.head_name as family2_head_name,
          f2.head_gender as family2_head_gender,
          f2.member_count as family2_member_count
        FROM spouse_relationships sr
        JOIN members m1 ON sr.spouse1_id = m1.id AND m1.deleted = false
        JOIN members m2 ON sr.spouse2_id = m2.id AND m2.deleted = false
        JOIN families_with_heads f1 ON f1.head_of_household_id = sr.spouse1_id
        JOIN families_with_heads f2 ON f2.head_of_household_id = sr.spouse2_id
        WHERE f1.family_id != f2.family_id
        ORDER BY sr.spouse1_id, sr.spouse2_id
      `;

      const result = await pool.query(query);

      // Group the results into duplicate family groups
      const duplicateGroups: DuplicateFamilyGroup[] = [];
      const processedPairs = new Set<string>();

      for (const row of result.rows) {
        const pairKey = `${row.spouse1_id}-${row.spouse2_id}`;
        if (processedPairs.has(pairKey)) continue;
        processedPairs.add(pairKey);

        duplicateGroups.push({
          duplicateId: `spouse-pair-${row.spouse1_id}-${row.spouse2_id}`,
          families: [
            {
              id: row.family1_id,
              family_name: row.family1_name,
              head_of_household_id: row.family1_head_id,
              head_name: row.family1_head_name,
              head_gender: row.family1_head_gender,
              member_count: row.family1_member_count,
              spouse_id: row.spouse2_id,
              spouse_name: row.spouse2_name,
            },
            {
              id: row.family2_id,
              family_name: row.family2_name,
              head_of_household_id: row.family2_head_id,
              head_name: row.family2_head_name,
              head_gender: row.family2_head_gender,
              member_count: row.family2_member_count,
              spouse_id: row.spouse1_id,
              spouse_name: row.spouse1_name,
            },
          ],
          reason: `${row.spouse1_name} și ${row.spouse2_name} sunt soți dar sunt în familii separate`,
        });
      }

      logger.info(`Found ${duplicateGroups.length} duplicate family groups`);
      return duplicateGroups;
    } catch (error) {
      logger.error('Error finding duplicate families', error as Error);
      throw error;
    }
  }

  /**
   * Merge two families - keep one and transfer all members to it
   * Optionally change the head of household of the kept family
   */
  async mergeFamilies(
    keepFamilyId: number,
    removeFamilyId: number,
    newHeadOfHouseholdId: number | undefined,
    userId: number
  ): Promise<{ mergedCount: number }> {
    const client = await pool.connect();

    try {
      await client.query('BEGIN');
      await setAuditActor(client, { userId, source: 'diagnostics' });

      // Verify both families exist
      const familiesCheck = await client.query(
        'SELECT id FROM families WHERE id = ANY($1::int[])',
        [[keepFamilyId, removeFamilyId]]
      );

      if (familiesCheck.rows.length !== 2) {
        throw new NotFoundError('Una sau ambele familii nu au fost găsite');
      }

      if (keepFamilyId === removeFamilyId) {
        throw new ValidationError('Nu poți uni o familie cu ea însăși');
      }

      // Transfer all family_relationships from removed family to kept family
      // First, delete any relationships that would create duplicates
      await client.query(
        `
        DELETE FROM family_relationships
        WHERE family_id = $2
          AND member_id IN (
            SELECT member_id FROM family_relationships WHERE family_id = $1
          )
        `,
        [keepFamilyId, removeFamilyId]
      );

      // Now transfer the remaining relationships
      const transferResult = await client.query(
        `
        UPDATE family_relationships
        SET family_id = $1, updated_at = CURRENT_TIMESTAMP
        WHERE family_id = $2
        `,
        [keepFamilyId, removeFamilyId]
      );

      // Update head of household if requested
      if (newHeadOfHouseholdId !== undefined) {
        await client.query(
          `
          UPDATE families
          SET head_of_household_id = $1, updated_at = CURRENT_TIMESTAMP
          WHERE id = $2
          `,
          [newHeadOfHouseholdId, keepFamilyId]
        );
      }

      // Delete the removed family
      await client.query('DELETE FROM families WHERE id = $1', [removeFamilyId]);

      await client.query('COMMIT');

      logger.info(
        `Merged family ${removeFamilyId} into ${keepFamilyId}, transferred ${transferResult.rowCount} relationships`
      );

      return { mergedCount: transferResult.rowCount || 0 };
    } catch (error) {
      await client.query('ROLLBACK');
      logger.error('Error merging families', error as Error);
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Find duplicate members based on exact name and birth date match
   */
  async findDuplicateMembers(): Promise<DuplicateMemberGroup[]> {
    try {
      const query = `
        WITH duplicate_groups AS (
          SELECT
            LOWER(first_name) as lower_first_name,
            LOWER(last_name) as lower_last_name,
            birth_date,
            COUNT(*) as duplicate_count,
            ARRAY_AGG(id ORDER BY created_at ASC) as member_ids
          FROM members
          WHERE deleted = false
          GROUP BY LOWER(first_name), LOWER(last_name), birth_date
          HAVING COUNT(*) > 1
        ),
        member_families AS (
          SELECT DISTINCT ON (fr.member_id)
            fr.member_id,
            fr.family_id,
            f.family_name
          FROM family_relationships fr
          JOIN families f ON fr.family_id = f.id
          ORDER BY fr.member_id, fr.created_at ASC
        )
        SELECT
          dg.lower_first_name,
          dg.lower_last_name,
          dg.birth_date,
          dg.duplicate_count,
          m.id,
          m.first_name,
          m.last_name,
          m.full_name,
          m.email,
          m.phone_number,
          mf.family_id,
          mf.family_name,
          m.is_registered_member,
          CASE WHEN u.id IS NOT NULL THEN true ELSE false END as has_user_account
        FROM duplicate_groups dg
        JOIN members m ON m.id = ANY(dg.member_ids)
        LEFT JOIN member_families mf ON m.id = mf.member_id
        LEFT JOIN users u ON u.member_id = m.id AND u.is_active = true
        ORDER BY dg.birth_date, dg.lower_last_name, dg.lower_first_name, m.created_at ASC
      `;

      const result = await pool.query(query);

      // Group by name + birth date
      const groupsMap = new Map<string, DuplicateMemberGroup>();

      for (const row of result.rows) {
        const groupKey = `${row.lower_first_name}-${row.lower_last_name}-${row.birth_date}`;

        if (!groupsMap.has(groupKey)) {
          groupsMap.set(groupKey, {
            duplicateId: groupKey,
            members: [],
            reason: `Același nume (${row.first_name} ${row.last_name}) și aceeași dată de naștere (${row.birth_date})`,
          });
        }

        groupsMap.get(groupKey)!.members.push({
          id: row.id,
          first_name: row.first_name,
          last_name: row.last_name,
          full_name: row.full_name,
          birth_date: row.birth_date,
          email: row.email,
          phone_number: row.phone_number,
          family_id: row.family_id,
          family_name: row.family_name,
          is_registered_member: row.is_registered_member,
          has_user_account: row.has_user_account,
        });
      }

      const duplicateGroups = Array.from(groupsMap.values());

      logger.info(`Found ${duplicateGroups.length} duplicate member groups`);
      return duplicateGroups;
    } catch (error) {
      logger.error('Error finding duplicate members', error as Error);
      throw error;
    }
  }

  /**
   * Merge two members - keep one and transfer all relationships to it
   */
  async mergeMembers(
    keepMemberId: number,
    removeMemberId: number,
    userId: number
  ): Promise<{ transferredRelationships: number; transferredUser: boolean }> {
    const client = await pool.connect();

    try {
      await client.query('BEGIN');
      await setAuditActor(client, { userId, source: 'diagnostics' });

      // Verify both members exist
      const membersCheck = await client.query(
        'SELECT id, deleted FROM members WHERE id = ANY($1::int[])',
        [[keepMemberId, removeMemberId]]
      );

      if (membersCheck.rows.length !== 2) {
        throw new NotFoundError('Unul sau ambii membri nu au fost găsiți');
      }

      if (membersCheck.rows.some((row: any) => row.deleted)) {
        throw new ValidationError('Unul dintre membri este deja șters');
      }

      if (keepMemberId === removeMemberId) {
        throw new ValidationError('Nu poți uni un membru cu el însuși');
      }

      // Only a real duplicate; the removed record is deleted, so it must be allowed to leave the list like a deletion
      await assertDuplicatePair(client, keepMemberId, removeMemberId);
      await new MemberLeaderGuard().assertCanLeaveList(removeMemberId);

      // Check if keepMember has a user account
      const keepMemberUser = await client.query(
        'SELECT id FROM users WHERE member_id = $1 AND is_active = true',
        [keepMemberId]
      );

      let transferredUser = false;

      // If removeMember has a user but keepMember doesn't, transfer it
      if (keepMemberUser.rows.length === 0) {
        const transferUserResult = await client.query(
          `
          UPDATE users
          SET member_id = $1, updated_at = CURRENT_TIMESTAMP
          WHERE member_id = $2 AND is_active = true
          RETURNING id
          `,
          [keepMemberId, removeMemberId]
        );

        transferredUser = (transferUserResult.rowCount || 0) > 0;
        for (const account of transferUserResult.rows) {
          await new AccessAuditRepository().insert(client, {
            actorUserId: userId, action: 'user_member_linked', targetUserId: account.id,
            details: { memberId: keepMemberId, mergedFromMemberId: removeMemberId },
          });
        }
      }

      // Move the removed member's links to the kept member. A link the kept member already
      // has is dropped first: UPDATE has no ON CONFLICT, and the copy would break the unique key.
      await client.query(
        `
        DELETE FROM family_relationships dup
        USING family_relationships kept
        WHERE dup.member_id = $2
          AND kept.member_id = $1
          AND kept.family_id = dup.family_id
          AND kept.relationship_type = dup.relationship_type
          AND kept.related_member_id = dup.related_member_id
        `,
        [keepMemberId, removeMemberId]
      );
      await client.query(
        `
        UPDATE family_relationships
        SET member_id = $1, updated_at = CURRENT_TIMESTAMP
        WHERE member_id = $2
        `,
        [keepMemberId, removeMemberId]
      );

      // The removed record's status history (transfers, departures) belongs to the kept member
      await client.query(
        'UPDATE member_status_history SET member_id = $1 WHERE member_id = $2',
        [keepMemberId, removeMemberId]
      );

      // Same for links that point at the removed member
      await client.query(
        `
        DELETE FROM family_relationships dup
        USING family_relationships kept
        WHERE dup.related_member_id = $2
          AND kept.related_member_id = $1
          AND kept.family_id = dup.family_id
          AND kept.member_id = dup.member_id
          AND kept.relationship_type = dup.relationship_type
        `,
        [keepMemberId, removeMemberId]
      );
      await client.query(
        `
        UPDATE family_relationships
        SET related_member_id = $1, updated_at = CURRENT_TIMESTAMP
        WHERE related_member_id = $2
        `,
        [keepMemberId, removeMemberId]
      );

      // The two records were linked to each other: that would now be a link to oneself
      await client.query(
        'DELETE FROM family_relationships WHERE member_id = $1 AND related_member_id = $1',
        [keepMemberId]
      );

      // Update families where member is head of household
      await client.query(
        `
        UPDATE families
        SET head_of_household_id = $1, updated_at = CURRENT_TIMESTAMP
        WHERE head_of_household_id = $2
        `,
        [keepMemberId, removeMemberId]
      );

      // The kept member gets the removed record's tags it does not already have (each move is in the history)
      await client.query(
        `INSERT INTO member_tag_assignments (member_id, tag_id, assigned_by)
         SELECT $1, tag_id, assigned_by FROM member_tag_assignments WHERE member_id = $2
         ON CONFLICT DO NOTHING`,
        [keepMemberId, removeMemberId]
      );
      await client.query('DELETE FROM member_tag_assignments WHERE member_id = $1', [removeMemberId]);

      // Count transferred relationships
      const relationshipsCount = await client.query(
        'SELECT COUNT(*) as count FROM family_relationships WHERE member_id = $1 OR related_member_id = $1',
        [keepMemberId]
      );

      // Soft delete the removed member
      await client.query(
        `
        UPDATE members
        SET deleted = true, updated_by = $2, updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
        `,
        [removeMemberId, userId]
      );

      await client.query('COMMIT');

      logger.info(`Merged member ${removeMemberId} into ${keepMemberId}`);

      return {
        transferredRelationships: parseInt(relationshipsCount.rows[0].count),
        transferredUser,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      logger.error('Error merging members', error as Error);
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Find duplicate phone numbers
   * Same phone number used by multiple members
   */
  async findDuplicatePhones(): Promise<DuplicateContactGroup[]> {
    try {
      const query = `
        WITH duplicate_phones AS (
          SELECT
            phone_number,
            COUNT(*) as duplicate_count,
            ARRAY_AGG(id ORDER BY created_at ASC) as member_ids
          FROM members
          WHERE deleted = false
            AND phone_number IS NOT NULL
            AND phone_number != ''
          GROUP BY phone_number
          HAVING COUNT(*) > 1
        ),
        member_families AS (
          SELECT DISTINCT ON (fr.member_id)
            fr.member_id,
            fr.family_id,
            f.family_name
          FROM family_relationships fr
          JOIN families f ON fr.family_id = f.id
          ORDER BY fr.member_id, fr.created_at ASC
        )
        SELECT
          dp.phone_number,
          dp.duplicate_count,
          m.id,
          m.first_name,
          m.last_name,
          m.full_name,
          m.email,
          m.phone_number as member_phone,
          mf.family_id,
          mf.family_name,
          m.is_registered_member
        FROM duplicate_phones dp
        JOIN members m ON m.id = ANY(dp.member_ids)
        LEFT JOIN member_families mf ON m.id = mf.member_id
        ORDER BY dp.phone_number, m.created_at ASC
      `;

      const result = await pool.query(query);

      // Group by phone number
      const groupsMap = new Map<string, DuplicateContactGroup>();

      for (const row of result.rows) {
        const groupKey = row.phone_number;

        if (!groupsMap.has(groupKey)) {
          groupsMap.set(groupKey, {
            duplicateId: `phone-${groupKey}`,
            contactValue: groupKey,
            contactType: 'phone',
            members: [],
            reason: `Același număr de telefon (${groupKey}) este folosit de mai mulți membri`,
          });
        }

        groupsMap.get(groupKey)!.members.push({
          id: row.id,
          first_name: row.first_name,
          last_name: row.last_name,
          full_name: row.full_name,
          email: row.email,
          phone_number: row.member_phone,
          family_id: row.family_id,
          family_name: row.family_name,
          is_registered_member: row.is_registered_member,
        });
      }

      const duplicateGroups = Array.from(groupsMap.values());

      logger.info(`Found ${duplicateGroups.length} duplicate phone number groups`);
      return duplicateGroups;
    } catch (error) {
      logger.error('Error finding duplicate phones', error as Error);
      throw error;
    }
  }

  /**
   * Find duplicate email addresses
   * Same email used by multiple members
   */
  async findDuplicateEmails(): Promise<DuplicateContactGroup[]> {
    try {
      const query = `
        WITH duplicate_emails AS (
          SELECT
            LOWER(email) as email_lower,
            COUNT(*) as duplicate_count,
            ARRAY_AGG(id ORDER BY created_at ASC) as member_ids
          FROM members
          WHERE deleted = false
            AND email IS NOT NULL
            AND email != ''
            AND email NOT LIKE '%@temp.church.ro'
            AND email NOT LIKE '%@temp.invalid'
          GROUP BY LOWER(email)
          HAVING COUNT(*) > 1
        ),
        member_families AS (
          SELECT DISTINCT ON (fr.member_id)
            fr.member_id,
            fr.family_id,
            f.family_name
          FROM family_relationships fr
          JOIN families f ON fr.family_id = f.id
          ORDER BY fr.member_id, fr.created_at ASC
        )
        SELECT
          de.email_lower,
          de.duplicate_count,
          m.id,
          m.first_name,
          m.last_name,
          m.full_name,
          m.email,
          m.phone_number,
          mf.family_id,
          mf.family_name,
          m.is_registered_member
        FROM duplicate_emails de
        JOIN members m ON m.id = ANY(de.member_ids)
        LEFT JOIN member_families mf ON m.id = mf.member_id
        ORDER BY de.email_lower, m.created_at ASC
      `;

      const result = await pool.query(query);

      // Group by email
      const groupsMap = new Map<string, DuplicateContactGroup>();

      for (const row of result.rows) {
        const groupKey = row.email_lower;

        if (!groupsMap.has(groupKey)) {
          groupsMap.set(groupKey, {
            duplicateId: `email-${groupKey}`,
            contactValue: groupKey,
            contactType: 'email',
            members: [],
            reason: `Același email (${groupKey}) este folosit de mai mulți membri`,
          });
        }

        groupsMap.get(groupKey)!.members.push({
          id: row.id,
          first_name: row.first_name,
          last_name: row.last_name,
          full_name: row.full_name,
          email: row.email,
          phone_number: row.phone_number,
          family_id: row.family_id,
          family_name: row.family_name,
          is_registered_member: row.is_registered_member,
        });
      }

      const duplicateGroups = Array.from(groupsMap.values());

      logger.info(`Found ${duplicateGroups.length} duplicate email groups`);
      return duplicateGroups;
    } catch (error) {
      logger.error('Error finding duplicate emails', error as Error);
      throw error;
    }
  }

  /**
   * Find families with no active members
   * These are families where all members are inactive (transferred, excluded, deceased, etc.)
   */
  async findEmptyFamilies(): Promise<EmptyFamily[]> {
    try {
      const query = `
        SELECT
          f.id,
          f.family_name,
          f.head_of_household_id,
          m.full_name as head_name,
          COUNT(DISTINCT fr.member_id) as total_members,
          COUNT(DISTINCT CASE
            WHEN fm.deleted = false
            AND fm.is_registered_member = true
            AND fm.member_status = 'active'
            THEN fm.id
          END) as active_members,
          COUNT(DISTINCT CASE
            WHEN fm.member_status != 'active' OR fm.is_registered_member = false
            THEN fm.id
          END) as inactive_members
        FROM families f
        LEFT JOIN members m ON f.head_of_household_id = m.id AND m.deleted = false
        LEFT JOIN family_relationships fr ON fr.family_id = f.id
        LEFT JOIN members fm ON fr.member_id = fm.id AND fm.deleted = false
        GROUP BY f.id, f.family_name, f.head_of_household_id, m.full_name
        HAVING COUNT(DISTINCT CASE
          WHEN fm.deleted = false
          AND fm.is_registered_member = true
          AND fm.member_status = 'active'
          THEN fm.id
        END) = 0
        AND COUNT(DISTINCT fr.member_id) > 0
        ORDER BY f.id
      `;

      const result = await pool.query(query);

      const emptyFamilies: EmptyFamily[] = result.rows.map(row => ({
        id: row.id,
        family_name: row.family_name,
        head_of_household_id: row.head_of_household_id,
        head_name: row.head_name,
        total_members: parseInt(row.total_members),
        inactive_members: parseInt(row.inactive_members),
        reason: `Familia nu mai are membri activi (${row.inactive_members} membri inactivi/transferați)`,
      }));

      logger.info(`Found ${emptyFamilies.length} empty families`);
      return emptyFamilies;
    } catch (error) {
      logger.error('Error finding empty families', error as Error);
      throw error;
    }
  }

  /**
   * Delete a family that has no active members
   * Validates that the family exists and has no active members before deletion
   */
  async deleteFamily(familyId: number, userId: number): Promise<void> {
    const client = await pool.connect();

    try {
      await client.query('BEGIN');
      await setAuditActor(client, { userId, source: 'diagnostics' });

      // Verify family exists
      const familyCheck = await client.query(
        'SELECT id FROM families WHERE id = $1',
        [familyId]
      );

      if (familyCheck.rows.length === 0) {
        throw new NotFoundError('Familia nu a fost găsită');
      }

      // Check that family has no active members
      const activeMembersCheck = await client.query(
        `SELECT COUNT(*) as active_count
         FROM family_relationships fr
         JOIN members m ON fr.member_id = m.id
         WHERE fr.family_id = $1
           AND m.deleted = false
           AND m.is_registered_member = true
           AND m.member_status = 'active'`,
        [familyId]
      );

      if (parseInt(activeMembersCheck.rows[0].active_count) > 0) {
        throw new ValidationError(
          'Nu se poate șterge o familie care conține membri activi'
        );
      }

      // Delete all family relationships
      await client.query(
        'DELETE FROM family_relationships WHERE family_id = $1',
        [familyId]
      );

      // Delete the family
      await client.query('DELETE FROM families WHERE id = $1', [familyId]);

      await client.query('COMMIT');

      logger.info(`Deleted empty family ${familyId}`);
    } catch (error) {
      await client.query('ROLLBACK');
      logger.error(`Error deleting family ${familyId}`, error as Error);
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Find unregistered members (dependents) who are now adults (18+)
   * These members should be reviewed - either register them or mark as inactive
   */
  async findAdultDependents(): Promise<any[]> {
    try {
      const query = `
        WITH unique_members AS (
          SELECT DISTINCT ON (m.id)
            m.id,
            m.first_name,
            m.last_name,
            m.full_name,
            m.birth_date,
            EXTRACT(YEAR FROM AGE(m.birth_date)) as age,
            m.gender,
            m.email,
            m.phone_number,
            m.member_status,
            m.is_registered_member,
            m.created_at,
            f.id as family_id,
            f.family_name,
            fh.full_name as family_head_name
          FROM members m
          LEFT JOIN family_relationships fr ON m.id = fr.member_id
          LEFT JOIN families f ON fr.family_id = f.id
          LEFT JOIN members fh ON f.head_of_household_id = fh.id AND fh.deleted = false
          WHERE m.deleted = false
            AND m.is_registered_member = false
            AND m.member_status = 'active'
            AND m.birth_date IS NOT NULL
            AND EXTRACT(YEAR FROM AGE(m.birth_date)) >= 18
          ORDER BY m.id, fr.created_at ASC
        )
        SELECT *
        FROM unique_members
        ORDER BY age DESC, full_name
      `;

      const result = await pool.query(query);

      logger.info(`Found ${result.rows.length} adult dependents`);
      return result.rows;
    } catch (error) {
      logger.error('Error finding adult dependents', error as Error);
      throw error;
    }
  }

  /**
   * Mark adult dependents as inactive (bulk operation)
   * Updates member_status to 'manual' (inactive)
   */
  async markDependentsInactive(memberIds: number[], userId: number): Promise<{ updated: number }> {
    const client = await pool.connect();

    try {
      await client.query('BEGIN');
      await setAuditActor(client, { userId, source: 'diagnostics' });

      // Validate that all members exist and are unregistered dependents
      const validationQuery = `
        SELECT id, full_name, is_registered_member, member_status
        FROM members
        WHERE id = ANY($1) AND deleted = false
      `;
      const validationResult = await client.query(validationQuery, [memberIds]);

      if (validationResult.rows.length !== memberIds.length) {
        throw new ValidationError('Unii membri nu au fost găsiți');
      }

      // Check that all are unregistered
      const registeredMembers = validationResult.rows.filter(
        (m: any) => m.is_registered_member === true
      );

      if (registeredMembers.length > 0) {
        throw new ValidationError(
          `Nu se pot marca membri înregistrați ca inactivi: ${registeredMembers.map((m: any) => m.full_name).join(', ')}`
        );
      }

      // Update members to inactive status
      const updateQuery = `
        UPDATE members
        SET
          member_status = 'manual',
          updated_at = CURRENT_TIMESTAMP,
          updated_by = $2
        WHERE id = ANY($1)
          AND deleted = false
          AND is_registered_member = false
        RETURNING id, full_name
      `;

      const updateResult = await client.query(updateQuery, [memberIds, userId]);

      await client.query('COMMIT');

      logger.info(`Marked ${updateResult.rows.length} adult dependents as inactive`, {
        memberIds,
        userId,
      });

      return {
        updated: updateResult.rows.length,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      logger.error('Error marking dependents as inactive', error as Error);
      throw error;
    } finally {
      client.release();
    }
  }
}
