import { pool } from '../config/database';
import { withAuditActor } from '../audit/actor';
import { Logger } from '../utils/logger';
import { ForbiddenError, NotFoundError, ValidationError } from '../utils/errors';

const logger = new Logger('MemberProfileService');

export interface MemberProfile {
  id: number;
  fullName: string;
  email: string;
  phoneNumber: string;
  address: string; // Display only (concatenated)
  addressCity: string;
  addressStreet: string;
  addressStreetNo: string;
  addressBlockNo: string;
  addressStairway: string;
  addressFloor: number | null;
  addressAppartmentNo: number | null;
  birthDate: string;
  gender: string;
  maritalStatus: string;
  occupation: string;
  memberSince: string;
  /** When the user's account was created on the site (ISO string), or null if unknown. */
  registeredAt: string | null;
  membershipStatus: string;
  notes: string;
  families: Array<{ family_id: number; family_name: string }>;
}

export interface UpdateProfileData {
  phoneNumber?: string;
  addressCity?: string;
  addressStreet?: string;
  addressStreetNo?: string;
  addressBlockNo?: string;
  addressStairway?: string;
  addressFloor?: number;
  addressAppartmentNo?: number;
}

export class MemberProfileService {
  /**
   * Children a member can ask a Sunday school certificate for, with the gender their records give
   * (so the request form asks boy/girl only for the others).
   */
  async getCertificateChildren(
    userId: number,
    memberId: number,
    canViewMembers: boolean
  ): Promise<{ childNames: string[]; childGenders: Record<string, 'M' | 'F'> }> {
    if (!Number.isSafeInteger(memberId) || memberId < 1) {
      throw new ValidationError('Membrul selectat nu este valid');
    }

    const userResult = await pool.query(
      'SELECT member_id FROM users WHERE id = $1',
      [userId]
    );
    if (!userResult.rows[0]) {
      throw new NotFoundError('Utilizatorul nu a fost găsit');
    }
    if (userResult.rows[0].member_id !== memberId && !canViewMembers) {
      throw new ForbiddenError('Nu aveți permisiunea de a vedea copiii acestui membru');
    }

    const result = await pool.query(
      `SELECT DISTINCT child.full_name, child.gender
       FROM members requester
       JOIN family_relationships fr
         ON (fr.member_id = requester.id AND fr.relationship_type = 'child')
         OR (fr.related_member_id = requester.id AND fr.relationship_type = 'parent')
       JOIN members child ON child.id = CASE
           WHEN fr.member_id = requester.id THEN fr.related_member_id
           ELSE fr.member_id
         END
         AND child.deleted = false AND child.member_status = 'active'
         AND child.birth_date <= CURRENT_DATE
         AND child.birth_date > CURRENT_DATE - INTERVAL '19 years'
       WHERE requester.id = $1
         AND requester.deleted = false
         AND requester.member_status = 'active'
       ORDER BY child.full_name`,
      [memberId]
    );

    const childGenders: Record<string, 'M' | 'F'> = {};
    for (const row of result.rows) {
      if (row.gender === 'M' || row.gender === 'F') childGenders[row.full_name] = row.gender;
    }
    return { childNames: [...new Set(result.rows.map(row => row.full_name as string))], childGenders };
  }

  async getProfileByUserId(userId: number): Promise<MemberProfile> {
    // First, check if user has a member_id (most users do)
    const userResult = await pool.query(
      `SELECT u.id, u.email, u.member_id, u.created_at
       FROM users u
       WHERE u.id = $1`,
      [userId]
    );

    if (userResult.rows.length === 0) {
      throw new NotFoundError('Utilizatorul nu a fost găsit');
    }

    const user = userResult.rows[0];

    // If user has no member_id (e.g., admin users), return minimal profile
    if (!user.member_id) {
      logger.warn(`User ${userId} (${user.email}) has no member_id - returning minimal profile`);

      return {
        id: 0, // No member ID
        fullName: user.email.split('@')[0], // Use email prefix as name
        email: user.email,
        phoneNumber: '',
        address: '',
        addressCity: '',
        addressStreet: '',
        addressStreetNo: '',
        addressBlockNo: '',
        addressStairway: '',
        addressFloor: null,
        addressAppartmentNo: null,
        birthDate: '',
        gender: '',
        maritalStatus: '',
        occupation: '',
        memberSince: '',
        registeredAt: toIsoOrNull(user.created_at),
        membershipStatus: 'admin', // Special status for admin users
        notes: 'Cont administrativ fără profil de membru',
        families: [],
      };
    }

    // User has member_id - fetch full member profile
    const result = await pool.query(
      `SELECT
        m.id,
        m.full_name,
        m.email,
        m.phone_number,
        CONCAT_WS(', ', m.address_street, m.address_street_no, m.address_city) as address,
        m.address_city,
        m.address_street,
        m.address_street_no,
        m.address_block_no,
        m.address_stairway,
        m.address_floor,
        m.address_appartment_no,
        m.birth_date,
        m.gender,
        m.marital_status,
        '' as occupation,
        m.member_since,
        CASE WHEN m.member_status = 'active' THEN 'active' ELSE 'inactive' END as membership_status,
        m.notes
      FROM members m
      WHERE m.id = $1 AND m.deleted = false`,
      [user.member_id]
    );

    if (result.rows.length === 0) {
      throw new NotFoundError('Profilul membrului nu a fost găsit');
    }

    const member = result.rows[0];

    // Get all distinct families this member belongs to
    const familiesResult = await pool.query(
      `SELECT DISTINCT f.id as family_id, f.family_name
       FROM family_relationships fr
       JOIN families f ON f.id = fr.family_id
       WHERE fr.member_id = $1
       ORDER BY f.family_name`,
      [member.id]
    );

    const families = familiesResult.rows;

    return {
      id: member.id,
      fullName: member.full_name,
      email: member.email,
      phoneNumber: member.phone_number,
      address: member.address,
      addressCity: member.address_city,
      addressStreet: member.address_street,
      addressStreetNo: member.address_street_no,
      addressBlockNo: member.address_block_no,
      addressStairway: member.address_stairway,
      addressFloor: member.address_floor,
      addressAppartmentNo: member.address_appartment_no,
      birthDate: member.birth_date,
      gender: member.gender,
      maritalStatus: member.marital_status,
      occupation: member.occupation,
      memberSince: member.member_since,
      registeredAt: toIsoOrNull(user.created_at),
      membershipStatus: member.membership_status,
      notes: member.notes,
      families: families,
    };
  }

  async updateProfile(userId: number, data: UpdateProfileData): Promise<void> {
    const {
      phoneNumber,
      addressCity,
      addressStreet,
      addressStreetNo,
      addressBlockNo,
      addressStairway,
      addressFloor,
      addressAppartmentNo,
    } = data;

    // Verify member exists
    const checkResult = await pool.query(
      'SELECT m.id FROM members m JOIN users u ON u.member_id = m.id WHERE u.id = $1 AND m.deleted = false',
      [userId]
    );

    if (checkResult.rows.length === 0) {
      throw new NotFoundError('Profilul membrului nu a fost găsit');
    }

    const memberId = checkResult.rows[0].id;

    // Build dynamic update query
    const updates: string[] = [];
    const values: any[] = [];
    let paramCount = 1;

    if (phoneNumber !== undefined) {
      updates.push(`phone_number = $${paramCount}`);
      values.push(phoneNumber);
      paramCount++;
    }

    if (addressCity !== undefined) {
      updates.push(`address_city = $${paramCount}`);
      values.push(addressCity);
      paramCount++;
    }

    if (addressStreet !== undefined) {
      updates.push(`address_street = $${paramCount}`);
      values.push(addressStreet);
      paramCount++;
    }

    if (addressStreetNo !== undefined) {
      updates.push(`address_street_no = $${paramCount}`);
      values.push(addressStreetNo);
      paramCount++;
    }

    if (addressBlockNo !== undefined) {
      updates.push(`address_block_no = $${paramCount}`);
      values.push(addressBlockNo);
      paramCount++;
    }

    if (addressStairway !== undefined) {
      updates.push(`address_stairway = $${paramCount}`);
      values.push(addressStairway);
      paramCount++;
    }

    if (addressFloor !== undefined) {
      updates.push(`address_floor = $${paramCount}`);
      values.push(addressFloor);
      paramCount++;
    }

    if (addressAppartmentNo !== undefined) {
      updates.push(`address_appartment_no = $${paramCount}`);
      values.push(addressAppartmentNo);
      paramCount++;
    }

    if (updates.length === 0) {
      throw new ValidationError('Nu există date de actualizat');
    }

    updates.push(`updated_by = $${paramCount}`);
    values.push(userId);
    paramCount++;

    updates.push(`updated_at = CURRENT_TIMESTAMP`);
    values.push(memberId);

    const query = `
      UPDATE members
      SET ${updates.join(', ')}
      WHERE id = $${paramCount}
    `;

    await withAuditActor({ userId, source: 'profile' }, client => client.query(query, values));

    logger.info('Member profile updated', { userId, memberId });
  }
}

function toIsoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
