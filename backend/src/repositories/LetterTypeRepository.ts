import { pool } from '../config/database';
import { CONFIDENTIAL_SUBJECT } from '../services/letterAccess';

/** A letter type as stored, with how many letters (drafts included) were made from it. */
export interface LetterTypeRow {
  id: number;
  name: string;
  title: string;
  body_male: string;
  body_female: string;
  body_neutral: string | null;
  sign_pastor: boolean;
  sign_secretary: boolean;
  show_stamp: boolean;
  is_active: boolean;
  letter_count: number;
  is_confidential: boolean;
}

export interface LetterTypeValues {
  name: string;
  title: string;
  bodyMale: string;
  bodyFemale: string;
  bodyNeutral: string | null;
  signPastor: boolean;
  signSecretary: boolean;
  showStamp: boolean;
  isActive: boolean;
  isConfidential: boolean;
}

const SELECT = `
  SELECT t.id, t.name, t.title, t.body_male, t.body_female, t.body_neutral, t.sign_pastor, t.sign_secretary,
         t.show_stamp, t.is_active, t.is_confidential, (SELECT COUNT(*) FROM letters l WHERE l.letter_type_id = t.id)::int AS letter_count
  FROM letter_types t`;

const COLUMNS = (v: LetterTypeValues) =>
  [v.name, v.title, v.bodyMale, v.bodyFemale, v.bodyNeutral, v.signPastor, v.signSecretary, v.showStamp, v.isActive,
    v.isConfidential];

export class LetterTypeRepository {
  async list(activeOnly = false, includeConfidential = false): Promise<LetterTypeRow[]> {
    const conditions = [activeOnly && 't.is_active', !includeConfidential && 'NOT t.is_confidential'].filter(Boolean);
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(`${SELECT} ${where} ORDER BY t.name`);
    return result.rows;
  }

  async findById(id: number): Promise<LetterTypeRow | null> {
    const result = await pool.query(`${SELECT} WHERE t.id = $1`, [id]);
    return result.rows[0] ?? null;
  }

  async create(values: LetterTypeValues, userId: number): Promise<LetterTypeRow> {
    const result = await pool.query(
      `INSERT INTO letter_types (name, title, body_male, body_female, body_neutral, sign_pastor, sign_secretary,
         show_stamp, is_active, is_confidential, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11) RETURNING id`,
      [...COLUMNS(values), userId]
    );
    return (await this.findById(result.rows[0].id))!;
  }

  async update(id: number, values: LetterTypeValues, userId: number): Promise<LetterTypeRow | null> {
    const result = await pool.query(
      `UPDATE letter_types
       SET name = $1, title = $2, body_male = $3, body_female = $4, body_neutral = $5, sign_pastor = $6,
           sign_secretary = $7, show_stamp = $8, is_active = $9, is_confidential = $10, updated_by = $11,
           updated_at = NOW()
       WHERE id = $12`,
      [...COLUMNS(values), userId, id]
    );
    if (!result.rowCount) return null;
    if (values.isConfidential) await this.hideRegistryDetails(id);
    return this.findById(id);
  }

  /** A type made confidential later: the registry rows of its letters lose their details too */
  private async hideRegistryDetails(typeId: number): Promise<void> {
    await pool.query(
      `UPDATE registry_entries e SET subject = $2, counterparty = NULL
       FROM letters l
       WHERE e.source_type = 'letter' AND e.source_id = l.id AND l.letter_type_id = $1
         AND (e.subject <> $2 OR e.counterparty IS NOT NULL)`,
      [typeId, CONFIDENTIAL_SUBJECT]
    );
  }

  async delete(id: number): Promise<void> {
    await pool.query('DELETE FROM letter_types WHERE id = $1', [id]);
  }
}
