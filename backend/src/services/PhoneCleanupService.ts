import { pool } from '../config/database';
import { withAuditActor } from '../audit/actor';
import { isValidE164, normalizeRomanianPhone } from '../utils/phoneValidator';
import { Logger } from '../utils/logger';

const logger = new Logger('PhoneCleanupService');

interface InvalidPhoneMember {
  id: number;
  first_name: string;
  last_name: string;
  email: string | null;
  phone_number: string | null;
  suggested_fix: string | null;
}

interface FixResult {
  fixed: number;
  failed: number;
  errors: Array<{ memberId: number; error: string }>;
}

export class PhoneCleanupService {
  /**
   * Get all members with invalid phone numbers
   */
  async getMembersWithInvalidPhones(): Promise<InvalidPhoneMember[]> {
    const query = `
      SELECT
        id,
        first_name,
        last_name,
        email,
        phone_number
      FROM members
      WHERE deleted = false
        AND phone_number IS NOT NULL
        AND phone_number != ''
      ORDER BY last_name, first_name
    `;

    const result = await pool.query(query);

    // Filter and add suggested fixes
    const invalidMembers: InvalidPhoneMember[] = [];

    for (const row of result.rows) {
      const phoneNumber = row.phone_number;

      // Check if phone is invalid
      if (!isValidE164(phoneNumber)) {
        const suggestedFix = normalizeRomanianPhone(phoneNumber);

        invalidMembers.push({
          id: row.id,
          first_name: row.first_name,
          last_name: row.last_name,
          email: row.email,
          phone_number: phoneNumber,
          suggested_fix: suggestedFix,
        });
      }
    }

    logger.info('Found members with invalid phones', {
      total: result.rows.length,
      invalid: invalidMembers.length,
    });

    return invalidMembers;
  }

  /**
   * Fix phone numbers for specified members
   */
  async fixPhoneNumbers(memberIds: number[], userId: number): Promise<FixResult> {
    const result: FixResult = {
      fixed: 0,
      failed: 0,
      errors: [],
    };

    // Get members to fix
    const membersQuery = `
      SELECT id, phone_number
      FROM members
      WHERE id = ANY($1)
        AND deleted = false
    `;

    const membersResult = await pool.query(membersQuery, [memberIds]);

    // Process each member
    for (const member of membersResult.rows) {
      try {
        const normalized = normalizeRomanianPhone(member.phone_number);

        if (!normalized) {
          result.failed++;
          result.errors.push({
            memberId: member.id,
            error: 'Nu s-a putut normaliza numărul de telefon',
          });
          continue;
        }

        // Update phone number
        await withAuditActor({ userId, source: 'phone_cleanup' }, client => client.query(
          `UPDATE members
           SET phone_number = $1,
               updated_at = CURRENT_TIMESTAMP,
               updated_by = $2
           WHERE id = $3`,
          [normalized, userId, member.id]
        ));

        result.fixed++;
        logger.info('Phone number fixed', {
          memberId: member.id,
          old: member.phone_number,
          new: normalized,
        });
      } catch (error: any) {
        result.failed++;
        result.errors.push({
          memberId: member.id,
          error: error.message || 'Eroare necunoscută',
        });
        logger.error('Failed to fix phone number', error, { memberId: member.id });
      }
    }

    logger.info('Phone cleanup completed', {
      fixed: result.fixed,
      failed: result.failed,
      errorCount: result.errors.length
    });

    return result;
  }
}
