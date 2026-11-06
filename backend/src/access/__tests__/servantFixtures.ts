import type { Client } from 'pg';

let counter = 0;

export interface MemberOptions { gender?: string; deleted?: boolean; registered?: boolean }

export async function addMember(db: Client, position: string | null, o: MemberOptions = {}): Promise<number> {
  const n = ++counter;
  const { rows } = await db.query(
    `INSERT INTO members (first_name, last_name, full_name, birth_date, gender, church_position, deleted, is_registered_member)
     VALUES ($1::text, 'Test', $1::text || ' Test', '1970-01-01', $2, $3, $4, $5) RETURNING id`,
    [`M${n}`, o.gender ?? 'M', position, o.deleted ?? false, o.registered ?? true]
  );
  return rows[0].id;
}

export async function addMembers(db: Client, positions: Array<string | null>): Promise<void> {
  for (const position of positions) await addMember(db, position);
}

/** An account of the member, holding the access roles named */
export async function addAccount(db: Client, memberId: number, roles: string[]): Promise<number> {
  const { rows } = await db.query(
    `INSERT INTO users (email, password, member_id) VALUES ($1, 'x', $2) RETURNING id`, [`u${++counter}@example.test`, memberId]
  );
  for (const role of roles) {
    await db.query(
      `INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = $2`, [rows[0].id, role]
    );
  }
  return rows[0].id;
}


/** Read-only: accounts whose position and Pastor role disagree. Migration 078 leaves them as they are (they may be deliberate). */
export const ROLE_MISMATCHES = `
  SELECT m.id AS member_id, m.full_name, m.church_position, u.id AS user_id, u.email,
         'leading position, no Pastor role' AS mismatch
  FROM members m
  JOIN servant_types t ON t.name = m.church_position AND t.leads_church
  JOIN users u ON u.member_id = m.id
  WHERE m.deleted = false
    AND NOT EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND r.name = 'pastor')
  UNION ALL
  SELECT m.id, m.full_name, m.church_position, u.id, u.email, 'Pastor role, no leading position'
  FROM users u
  JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id AND r.name = 'pastor'
  LEFT JOIN members m ON m.id = u.member_id
  WHERE NOT EXISTS (SELECT 1 FROM servant_types t WHERE t.name = m.church_position AND t.leads_church)
  ORDER BY 1, 6`;


export const positionsOf = async (db: Client) =>
  (await db.query(`SELECT church_position AS p FROM members WHERE first_name LIKE 'M%' ORDER BY id`)).rows.map(r => r.p);
