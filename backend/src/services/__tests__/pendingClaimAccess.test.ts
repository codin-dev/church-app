import type { Client } from 'pg';
import bcrypt from 'bcrypt';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool, resetToken: '' }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));
vi.mock('../EmailService', () => ({
  EmailService: class {
    async sendPasswordResetEmail(_email: string, token: string) { holder.resetToken = token; }
  },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { AuthService } from '../AuthService';
import { AccessUserService } from '../AccessUserService';

const pg = new ThrowawayPostgres();
let db: Client;

const PENDING_LOGIN = 'Contul tău așteaptă aprobarea secretarului bisericii.';

async function fixture() {
  const fresh = await pg.freshDb();
  db = fresh.db;
  holder.pool = fresh.pool;
  const member = (await db.query(
    `INSERT INTO members (first_name, last_name, full_name, birth_date, gender, is_registered_member)
     VALUES ('Ana', 'Florescu', 'Florescu Ana', '1985-03-01', 'F', true) RETURNING id`
  )).rows[0].id;
  const admin = (await db.query(
    `INSERT INTO users (email, password, is_active) VALUES ('admin@example.ro', 'x', true) RETURNING id`
  )).rows[0].id;
  await db.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = 'admin'`, [admin]);
  const pending = (await db.query(
    `INSERT INTO users (email, password, member_id, is_active, approval_status, claim_channel, claim_contact, claim_requested_at)
     VALUES ('ana@example.ro', $1, $2, false, 'pending', 'email', 'ana@example.ro', NOW()) RETURNING id`,
    [await bcrypt.hash('Parola-buna1', 4), member]
  )).rows[0].id;
  return { admin, pending };
}

describe.skipIf(!binDir)('a pending claimed account', () => {
  beforeAll(() => pg.start('999'), 120000);
  afterAll(() => pg.stop());

  it('with the right password is told it awaits approval', async () => {
    await fixture();
    await expect(new AuthService().login('ana@example.ro', 'Parola-buna1')).rejects.toThrow(PENDING_LOGIN);
  });

  it('with a wrong password gets the usual error, so its state stays hidden', async () => {
    await fixture();
    await expect(new AuthService().login('ana@example.ro', 'ghicit')).rejects.toThrow('Email/telefon sau parolă incorectă');
  });

  it('still cannot log in after a password reset', async () => {
    await fixture();
    const auth = new AuthService();
    await auth.requestPasswordReset('ana@example.ro');
    await auth.resetPassword(holder.resetToken, 'Parola-noua2');

    await expect(auth.login('ana@example.ro', 'Parola-noua2')).rejects.toThrow(PENDING_LOGIN);
  });

  it('cannot be turned active from the access page', async () => {
    const { admin, pending } = await fixture();

    await expect(new AccessUserService().reactivate(admin, pending))
      .rejects.toThrow('Contul așteaptă aprobarea. Aprobă-l din «Cereri de activare».');
    expect((await db.query('SELECT is_active FROM users WHERE id = $1', [pending])).rows[0].is_active).toBe(false);
  });
});
