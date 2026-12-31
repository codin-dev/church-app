import { pool } from '../config/database';

/** The public forms whose requests confirm by email, with their table and time column (fixed SQL, no input) */
const FORMS = {
  baptism: `SELECT NOT EXISTS (
      SELECT 1 FROM baptism_requests
      WHERE LOWER(BTRIM(email)) = LOWER(BTRIM($1)) AND id <> $2 AND created_at > CURRENT_TIMESTAMP - INTERVAL '1 day'
    ) AS may`,
  registration: `SELECT NOT EXISTS (
      SELECT 1 FROM registration_requests
      WHERE LOWER(BTRIM(email)) = LOWER(BTRIM($1)) AND id <> $2 AND submitted_at > CURRENT_TIMESTAMP - INTERVAL '1 day'
    ) AS may`,
} as const;

/**
 * The address typed in a public form gets a confirmation only if no other request of that form gave it in the last
 * day: anyone can type any address, and the church's mail server must not send message after message to somebody.
 */
export async function mayConfirmTo(form: keyof typeof FORMS, email: string, requestId: number): Promise<boolean> {
  const { rows } = await pool.query(FORMS[form], [email, requestId]);
  return rows[0]?.may === true;
}

/** Limit paid confirmations on public forms to one per phone and form per day. */
export async function mayTextTo(form: keyof typeof FORMS, phone: string, requestId: number): Promise<boolean> {
  const sql = form === 'registration'
    ? `SELECT NOT EXISTS (SELECT 1 FROM registration_requests WHERE phone_number = $1 AND id <> $2
         AND submitted_at > CURRENT_TIMESTAMP - INTERVAL '1 day') AS may`
    : `SELECT NOT EXISTS (SELECT 1 FROM baptism_requests WHERE phone = $1 AND id <> $2
         AND created_at > CURRENT_TIMESTAMP - INTERVAL '1 day') AS may`;
  return (await pool.query(sql, [phone, requestId])).rows[0]?.may === true;
}
