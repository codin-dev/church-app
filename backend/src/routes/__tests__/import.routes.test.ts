import type { AddressInfo } from 'net';
import express from 'express';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { config } from '../../config/env';
import { errorHandler } from '../../middleware/errorHandler';
import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { insertUser } from '../../test/pgFixtures';
import routes from '../import.routes';

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (sql: string, values: unknown[]) => holder.pool!.query(sql, values),
    connect: () => holder.pool!.connect(),
  },
}));
vi.mock('../../access/accessCache', () => ({
  loadLiveAccess: async ({ permissions }: { permissions: string[] }) =>
    ({ roles: [], permissions, isActive: true, sessionsRevokedAt: null }),
}));

const csv = '\uFEFFprenume,nume,data_nasterii,gen,telefon,membru_inregistrat\r\n' +
  'Ana,Exemplu,1970-01-01,F,,Da\r\nȘtefan,Exemplu,1970-01-01,M,,Da\r\n';

describe.skipIf(!binDir)('member CSV upload', () => {
  const pg = new ThrowawayPostgres();
  const app = express().use(routes).use(errorHandler);
  let server: ReturnType<typeof app.listen>;
  let userId: number;
  beforeAll(async () => {
    await pg.start('999');
    const { db, pool } = await pg.freshDb();
    holder.pool = pool;
    userId = await insertUser(db, 'operator@example.com', null);
    await new Promise<void>(resolve => { server = app.listen(0, '127.0.0.1', () => resolve()); });
  }, 120000);
  afterAll(async () => {
    server?.close();
    await pg.stop();
  });

  async function send(action: string, options: { data?: string; name?: string; selection?: string; permission?: boolean } = {}) {
    const body = new FormData();
    body.append('file', new Blob([options.data ?? csv]), options.name ?? '../../example.CSV');
    if (options.selection !== undefined) body.append('selectedRows', options.selection);
    const permissions = options.permission === false ? [] : ['manage_members'];
    const token = jwt.sign({ userId, permissions }, config.jwt.secret);
    const { port } = server.address() as AddressInfo;
    return fetch(`http://127.0.0.1:${port}/members/${action}`, {
      method: 'POST', body, headers: { Authorization: `Bearer ${token}` },
    });
  }

  it('checks permissions before parsing either upload and enforces the file and size limits', async () => {
    for (const action of ['preview', 'execute']) {
      expect((await send(action, { permission: false, name: 'wrong.txt' })).status).toBe(403);
      expect((await send(action, { name: 'wrong.txt' })).status).toBe(400);
    }
    expect((await send('preview', { data: 'a'.repeat(10 * 1024 * 1024 + 1) })).status).toBe(413);
  });

  it('previews without writes, rejects invalid row selections and imports only the selected UTF-8 row', async () => {
    const preview = await (await send('preview')).json();
    expect(preview).toMatchObject({ success: true, data: { totalRows: 2, created: 2 } });
    for (const selection of ['bad', '{}', '["3"]', '[1]']) {
      expect((await send('execute', { selection })).status).toBe(400);
    }
    const members = async () => (await holder.pool!.query('SELECT first_name FROM members')).rows;
    expect(await members()).toEqual([]);
    const executed = await (await send('execute', { selection: '[3]' })).json();
    expect(executed).toMatchObject({ success: true, data: { created: 1, updated: 0 } });
    expect(await members()).toEqual([{ first_name: 'Ștefan' }]);
  });
});
