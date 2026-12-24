import type { Client } from 'pg';
import bcrypt from 'bcrypt';
import type { NextFunction, Response } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));
vi.mock('../EmailService', () => ({
  EmailService: class { sendPasswordChangedEmail = async () => undefined; },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { AuthService } from '../AuthService';
import { authenticate } from '../../middleware/auth';
import type { AuthenticatedRequest } from '../../types';

const pg = new ThrowawayPostgres();
let db: Client;
const OLD = 'Parola1vechi';
const NEW = 'Parola2noua';

async function account(): Promise<number> {
  const fresh = await pg.freshDb();
  db = fresh.db;
  holder.pool = fresh.pool;
  return (await db.query(
    `INSERT INTO users (email, password, is_active) VALUES ('ion@example.test', $1, true) RETURNING id`,
    [await bcrypt.hash(OLD, 4)])).rows[0].id;
}

/** Whether `authenticate` lets this access token through */
function accepted(accessToken: string): Promise<boolean> {
  return new Promise(resolve => {
    const req = { headers: { authorization: `Bearer ${accessToken}` } } as AuthenticatedRequest;
    authenticate(req, {} as Response, ((error?: unknown) => resolve(!error)) as NextFunction);
  });
}
const refreshes = (refreshToken: string) =>
  new AuthService().refreshAccessToken(refreshToken).then(() => true, () => false);
// Tokens carry their issue time in whole seconds: wait into the next second, as two real sign-ins would be
const nextSecond = () => new Promise(resolve => setTimeout(resolve, 1100 - (Date.now() % 1000)));

describe.skipIf(!binDir)('sessions after a password change or reset', () => {
  beforeAll(async () => { await pg.start('999'); }, 180000);
  afterAll(async () => { await pg.stop(); });

  it('a password change ends every other session and keeps this device signed in', async () => {
    const userId = await account();
    const stolen = await new AuthService().login('ion@example.test', OLD);
    await nextSecond();

    const fresh = await new AuthService().changePassword(userId, OLD, NEW);
    const { rows: [accountRow] } = await db.query('SELECT password FROM users WHERE id = $1', [userId]);
    expect(bcrypt.getRounds(accountRow.password)).toBeGreaterThanOrEqual(10);
    expect(await bcrypt.compare(NEW, accountRow.password)).toBe(true);
    expect(await bcrypt.compare(OLD, accountRow.password)).toBe(false);

    expect(await refreshes(stolen.refreshToken)).toBe(false);
    expect(await accepted(stolen.accessToken)).toBe(false);
    expect(await accepted(fresh.accessToken)).toBe(true);
    expect(await refreshes(fresh.refreshToken)).toBe(true);
  });

  it('a password reset ends every session', async () => {
    await account();
    const stolen = await new AuthService().login('ion@example.test', OLD);
    await nextSecond();
    await db.query(
      `INSERT INTO password_reset_tokens (user_id, token, expires_at)
       SELECT id, encode(sha256('tok'::bytea), 'hex'), NOW() + INTERVAL '1 hour' FROM users`);

    await new AuthService().resetPassword('tok', NEW);

    expect(await refreshes(stolen.refreshToken)).toBe(false);
    expect(await accepted(stolen.accessToken)).toBe(false);
    await expect(new AuthService().resetPassword('tok', OLD)).rejects.toThrow('a fost deja folosit');
  });

  it('reports an expired reset link on every attempt without spending it', async () => {
    const userId = await account();
    const token = 'expired-test-link';
    await db.query(
      `INSERT INTO password_reset_tokens (user_id, token, expires_at)
       VALUES ($1, encode(sha256($2::bytea), 'hex'), NOW() - INTERVAL '1 hour')`,
      [userId, token]);

    const service = new AuthService();
    await expect(service.resetPassword(token, NEW)).rejects.toThrow('a expirat');
    await expect(service.resetPassword(token, NEW)).rejects.toThrow('a expirat');
    const { rows: [link] } = await db.query('SELECT used FROM password_reset_tokens WHERE user_id = $1', [userId]);
    expect(link.used).toBe(false);
  });

  it('logout ends the session of the refresh token it is given, not the others', async () => {
    await account();
    const phone = await new AuthService().login('ion@example.test', OLD);
    const laptop = await new AuthService().login('ion@example.test', OLD);

    await new AuthService().logout(phone.refreshToken);

    expect(await refreshes(phone.refreshToken)).toBe(false);
    expect(await refreshes(laptop.refreshToken)).toBe(true);
  });
});
