import type { PoolClient } from 'pg';
import { pool } from '../config/database';
import type { LetterVariant } from '../services/letterText';
import type { MemberAddress } from '../services/letterText';

/** A letter as stored, with its type's name and whether its registry number was cancelled. */
export interface LetterRow {
  id: number;
  letter_type_id: number;
  letter_type_name: string;
  status: 'draft' | 'issued';
  member_id: number | null;
  recipient_name: string;
  recipient_address: string;
  recipient_variant: LetterVariant;
  title: string;
  body_html: string;
  sign_pastor: boolean;
  sign_secretary: boolean;
  show_stamp: boolean;
  replaces_letter_id: number | null;
  registry_entry_id: number | null;
  registry_cancelled_at: Date | null;
  letter_number: string | null;
  file_path: string | null;
  issued_at: Date | null;
  created_at: Date;
  updated_at: Date;
  // The newest letter that re-issues this one after its number was cancelled
  replaced_by_id: number | null;
  // From the type: seen only by pastors and their readers (letterAccess.ts)
  is_confidential: boolean;
}

/** What a member's record gives a letter: name, variant, address and the dates its fields print. */
export interface LetterMember extends MemberAddress {
  id: number;
  full_name: string;
  gender: string;
  birth_date: Date | string | null;
  member_since: Date | string | null;
  baptism_date: Date | string | null;
}

export interface NewLetter {
  letterTypeId: number;
  memberId: number | null;
  recipientName: string;
  recipientAddress: string;
  recipientVariant: LetterVariant;
  title: string;
  bodyHtml: string;
  signPastor: boolean;
  signSecretary: boolean;
  showStamp: boolean;
  replacesLetterId: number | null;
  createdBy: number;
}

export interface DraftChanges {
  recipientName?: string;
  recipientAddress?: string;
  recipientVariant?: LetterVariant;
  title?: string;
  bodyHtml?: string;
}

export type LetterState = 'draft' | 'issued' | 'cancelled';

export interface LetterListFilter {
  year?: number;
  letterTypeId?: number;
  state?: LetterState;
  includeConfidential?: boolean;
}

const SELECT = `
  SELECT l.*, t.name AS letter_type_name, t.is_confidential, e.cancelled_at AS registry_cancelled_at,
    (SELECT MAX(r.id) FROM letters r WHERE r.replaces_letter_id = l.id) AS replaced_by_id
  FROM letters l
  JOIN letter_types t ON t.id = l.letter_type_id
  LEFT JOIN registry_entries e ON e.id = l.registry_entry_id`;

const STATE_CONDITIONS: Record<LetterState, string> = {
  draft: `l.status = 'draft'`,
  issued: `l.status = 'issued' AND e.cancelled_at IS NULL`,
  cancelled: `l.status = 'issued' AND e.cancelled_at IS NOT NULL`,
};

// The letter l was given to the member of the account with this id
const SHARED_WITH_USER = (userParam: string) => `EXISTS (
  SELECT 1 FROM confidential_letter_readers cr JOIN users u ON u.member_id = cr.member_id
  WHERE cr.letter_id = l.id AND u.id = ${userParam})`;

// A draft may change or be deleted only while no issue holds a live number for it
const NO_LIVE_NUMBER = `(registry_entry_id IS NULL OR EXISTS (
  SELECT 1 FROM registry_entries h WHERE h.id = letters.registry_entry_id AND h.cancelled_at IS NOT NULL))`;

// Draft columns a user may change, by field name
const DRAFT_COLUMNS: Record<keyof DraftChanges, string> = {
  recipientName: 'recipient_name',
  recipientAddress: 'recipient_address',
  recipientVariant: 'recipient_variant',
  title: 'title',
  bodyHtml: 'body_html',
};

export class LetterRepository {
  async findMember(memberId: number): Promise<LetterMember | null> {
    const result = await pool.query(
      `SELECT id, full_name, gender, birth_date, member_since, baptism_date, address_street, address_street_no,
              address_block_no, address_stairway, address_floor, address_appartment_no, address_city
       FROM members WHERE id = $1 AND deleted IS NOT TRUE`,
      [memberId]
    );
    return result.rows[0] ?? null;
  }

  async insert(v: NewLetter): Promise<number> {
    const result = await pool.query(
      `INSERT INTO letters (letter_type_id, member_id, recipient_name, recipient_address, recipient_variant, title,
         body_html, sign_pastor, sign_secretary, show_stamp, replaces_letter_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
      [v.letterTypeId, v.memberId, v.recipientName, v.recipientAddress, v.recipientVariant, v.title, v.bodyHtml,
        v.signPastor, v.signSecretary, v.showStamp, v.replacesLetterId, v.createdBy]
    );
    return result.rows[0].id;
  }

  async findById(id: number): Promise<LetterRow | null> {
    const result = await pool.query(`${SELECT} WHERE l.id = $1`, [id]);
    return result.rows[0] ?? null;
  }

  /** Locks the letter for an issue, so two issues of the same letter run one after the other. */
  async lockForIssue(client: PoolClient, id: number): Promise<LetterRow | null> {
    await client.query('SELECT id FROM letters WHERE id = $1 FOR UPDATE', [id]);
    const result = await client.query(`${SELECT} WHERE l.id = $1`, [id]);
    return result.rows[0] ?? null;
  }

  /** The number an issue in progress holds, or null once a failed issue gave it back. */
  async setRegistryEntry(client: PoolClient, id: number, entryId: number | null): Promise<void> {
    await client.query('UPDATE letters SET registry_entry_id = $2, updated_at = NOW() WHERE id = $1', [id, entryId]);
  }

  async markIssued(id: number, v: { letterNumber: string; filePath: string; issuedBy: number }): Promise<void> {
    await pool.query(
      `UPDATE letters SET status = 'issued', letter_number = $2, file_path = $3, issued_by = $4, issued_at = NOW(),
         updated_at = NOW()
       WHERE id = $1 AND status = 'draft'`,
      [id, v.letterNumber, v.filePath, v.issuedBy]
    );
  }

  /** Changes a draft that no issue holds; false when it is being issued. */
  async updateDraft(id: number, changes: DraftChanges): Promise<boolean> {
    const entries = Object.entries(changes).filter(([, value]) => value !== undefined) as [keyof DraftChanges, string][];
    if (entries.length === 0) return true;
    const sets = entries.map(([key], i) => `${DRAFT_COLUMNS[key]} = $${i + 2}`);
    const result = await pool.query(
      `UPDATE letters SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1 AND status = 'draft' AND ${NO_LIVE_NUMBER}`,
      [id, ...entries.map(([, value]) => value)]
    );
    return (result.rowCount ?? 0) > 0;
  }

  /** Deletes a draft that holds no live number; false when there was none. */
  async deleteDraft(id: number): Promise<boolean> {
    const result = await pool.query(
      `DELETE FROM letters WHERE id = $1 AND status = 'draft' AND ${NO_LIVE_NUMBER}`, [id]
    );
    return (result.rowCount ?? 0) > 0;
  }

  async list(filter: LetterListFilter): Promise<LetterRow[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];
    if (filter.year) {
      params.push(filter.year);
      conditions.push(`EXTRACT(YEAR FROM COALESCE(l.issued_at, l.created_at) AT TIME ZONE 'Europe/Bucharest') = $${params.length}`);
    }
    if (filter.letterTypeId) {
      params.push(filter.letterTypeId);
      conditions.push(`l.letter_type_id = $${params.length}`);
    }
    if (filter.state) conditions.push(STATE_CONDITIONS[filter.state]);
    if (!filter.includeConfidential) conditions.push('NOT t.is_confidential');
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(`${SELECT} ${where} ORDER BY COALESCE(l.issued_at, l.created_at) DESC, l.id DESC`, params);
    return result.rows;
  }

  async memberIdForUser(userId: number): Promise<number | null> {
    const result = await pool.query('SELECT member_id FROM users WHERE id = $1', [userId]);
    return result.rows[0]?.member_id ?? null;
  }

  /** Issued confidential letters a pastor gave to the member of this account, cancelled ones included */
  async listSharedWith(userId: number): Promise<LetterRow[]> {
    const result = await pool.query(
      `${SELECT} WHERE l.status = 'issued' AND t.is_confidential AND ${SHARED_WITH_USER('$1')}
       ORDER BY l.issued_at DESC`,
      [userId]
    );
    return result.rows;
  }

  async isSharedWith(letterId: number, userId: number): Promise<boolean> {
    const result = await pool.query(
      `SELECT 1 FROM letters l WHERE l.id = $1 AND ${SHARED_WITH_USER('$2')}`, [letterId, userId]
    );
    return (result.rowCount ?? 0) > 0;
  }

  /** Letters issued to a member, cancelled ones included; never drafts. */
  async listForMember(memberId: number): Promise<LetterRow[]> {
    const result = await pool.query(
      `${SELECT} WHERE l.member_id = $1 AND l.status = 'issued' ORDER BY l.issued_at DESC`, [memberId]
    );
    return result.rows;
  }
}
