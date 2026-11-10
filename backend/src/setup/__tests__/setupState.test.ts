import { readFileSync } from 'fs';
import { join } from 'path';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: { query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args) },
}));

import { MIGRATIONS, ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { SetupService } from '../SetupService';
import { generateSetupCode, hashSetupCode, normalizeSetupCode } from '../setupCode';

const MIGRATION_082 = readFileSync(join(MIGRATIONS, '082_setup_state.sql'), 'utf8');
const pg = new ThrowawayPostgres();

async function freshDb(): Promise<Client> {
  const { db, pool } = await pg.freshDb();
  holder.pool = pool;
  return db;
}

async function addUser(db: Client, email: string, role?: string): Promise<void> {
  const { rows } = await db.query(`INSERT INTO users (email, password, is_active) VALUES ($1, 'x', true) RETURNING id`, [email]);
  if (role) await db.query(`INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE name = $2`, [rows[0].id, role]);
}

describe.skipIf(!binDir)('migration 082_setup_state', () => {
  beforeAll(() => pg.start('082'), 120000);
  afterAll(() => pg.stop());

  it('an install with users is complete after 082', async () => {
    const db = await freshDb();
    await addUser(db, 'a@example.test', 'admin');
    await db.query(MIGRATION_082);
    const service = new SetupService();
    expect(await service.isComplete()).toBe(true);
    // A complete install shows no steps in the public status, even though its admin exists
    expect(await service.status()).toEqual({ required: false, adminExists: true, steps: {} });
    expect(await service.ensureCode()).toBeNull();
    expect(await service.issueCode()).toBeNull();
  });

  it('an empty install requires setup', async () => {
    const db = await freshDb();
    await db.query(MIGRATION_082);
    const service = new SetupService();
    expect(await service.isComplete()).toBe(false);
    expect(await service.status()).toEqual({ required: true, adminExists: false, steps: {}, proxyManaged: expect.any(Boolean) });
  });

  it('a non-admin user is not an admin; an admin counts as the admin step done', async () => {
    const db = await freshDb();
    await db.query(MIGRATION_082);
    await addUser(db, 'member@example.test');
    const service = new SetupService();
    expect(await service.status()).toMatchObject({ required: true, adminExists: false, steps: {}, proxyManaged: expect.any(Boolean) });
    await addUser(db, 'boss@example.test', 'admin');
    expect(await service.status()).toEqual({ required: true, adminExists: true, steps: { admin: 'done' }, proxyManaged: expect.any(Boolean) });
  });

  it('issues no code once an admin exists, at startup or by command', async () => {
    const db = await freshDb();
    await db.query(MIGRATION_082);
    await addUser(db, 'boss@example.test', 'admin');
    const service = new SetupService();
    expect(await service.ensureCode()).toBeNull();
    expect(await service.issueCode()).toBeNull();
    expect((await db.query('SELECT code_hash FROM setup_state')).rows[0].code_hash).toBeNull();
  });

  it('allows only the single row', async () => {
    const db = await freshDb();
    await db.query(MIGRATION_082);
    await expect(db.query('INSERT INTO setup_state (id) VALUES (2)')).rejects.toThrow();
    await expect(db.query('INSERT INTO setup_state (id) VALUES (1)')).rejects.toThrow();
  });

  it('the code is stored only as a hash', async () => {
    const db = await freshDb();
    await db.query(MIGRATION_082);
    const code = await new SetupService().ensureCode();
    expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    const { rows } = await db.query('SELECT code_hash FROM setup_state');
    expect(rows[0].code_hash).toBe(hashSetupCode(code!));
    expect(JSON.stringify(rows)).not.toContain(code!);
  });

  it('a restart issues a new code and replaces the stored hash', async () => {
    const db = await freshDb();
    await db.query(MIGRATION_082);
    const first = (await new SetupService().ensureCode())!;
    const second = (await new SetupService().ensureCode())!;
    expect(second).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(second).not.toBe(first);
    const { rows } = await db.query('SELECT code_hash FROM setup_state');
    expect(rows[0].code_hash).toBe(hashSetupCode(second));
  });

  it('no code once an admin exists', async () => {
    const db = await freshDb();
    await db.query(MIGRATION_082);
    const first = (await new SetupService().ensureCode())!;
    await addUser(db, 'boss@example.test', 'admin');
    expect(await new SetupService().ensureCode()).toBeNull();
    expect((await db.query('SELECT code_hash FROM setup_state')).rows[0].code_hash).toBe(hashSetupCode(first));
  });

  it('no code once setup is complete', async () => {
    const db = await freshDb();
    await db.query(MIGRATION_082);
    const first = (await new SetupService().ensureCode())!;
    await db.query('UPDATE setup_state SET completed_at = NOW()');
    expect(await new SetupService().ensureCode()).toBeNull();
    expect((await db.query('SELECT code_hash FROM setup_state')).rows[0].code_hash).toBe(hashSetupCode(first));
  });

  it('a new code replaces the old one', async () => {
    const db = await freshDb();
    await db.query(MIGRATION_082);
    const service = new SetupService();
    const first = (await service.issueCode())!;
    await db.query('UPDATE setup_state SET failed_attempts = 3, locked_until = NOW() + interval \'1 hour\'');
    const second = (await service.issueCode())!;
    expect(second).not.toBe(first);
    const { rows } = await db.query('SELECT code_hash, failed_attempts, locked_until FROM setup_state');
    expect(rows[0].code_hash).toBe(hashSetupCode(second));
    expect(rows[0].code_hash).not.toBe(hashSetupCode(first));
    expect(rows[0].failed_attempts).toBe(0);
    expect(rows[0].locked_until).toBeNull();
  });
});

describe('setup code', () => {
  it('normalizes lower case and a missing dash', () => {
    expect(normalizeSetupCode('k7qm2xpa')).toBe('K7QM-2XPA');
    expect(normalizeSetupCode(' k7qm 2xpa ')).toBe('K7QM-2XPA');
    expect(hashSetupCode('k7qm2xpa')).toBe(hashSetupCode('K7QM-2XPA'));
  });

  it('generates distinct readable codes', () => {
    const codes = new Set(Array.from({ length: 50 }, generateSetupCode));
    expect(codes.size).toBe(50);
    for (const code of codes) expect(code).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  });
});
