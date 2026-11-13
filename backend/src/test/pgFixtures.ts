import type { Client } from 'pg';

/** Invented people for tests that need real rows. */
export async function insertMember(db: Client, first: string, phone: string | null = null): Promise<number> {
  return (await db.query(
    `INSERT INTO members (first_name, last_name, full_name, birth_date, gender, phone_number)
     VALUES ($1::text, 'Exemplu', $1::text || ' Exemplu', '1980-01-01', 'M', $2) RETURNING id`,
    [first, phone])).rows[0].id;
}

export async function insertUser(db: Client, email: string, memberId: number | null): Promise<number> {
  return (await db.query(
    `INSERT INTO users (email, password, member_id, is_active) VALUES ($1, 'x', $2, true) RETURNING id`,
    [email, memberId])).rows[0].id;
}
