import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { rows, twilioConfigs, smsoConfigs } = vi.hoisted(() => ({
  rows: [] as Array<{ id: number; provider: string; is_active: boolean; config: Record<string, string> }>,
  twilioConfigs: [] as Array<Record<string, string>>,
  smsoConfigs: [] as Array<Record<string, string>>,
}));
vi.mock('../../access/accessCache', () => ({
  loadLiveAccess: async (c: { roles: string[]; permissions: string[] }) =>
    ({ roles: c.roles, permissions: c.permissions, isActive: true, sessionsRevokedAt: null }),
  invalidateAccess: () => {},
}));
vi.mock('../../config/database', () => ({ pool: { query: vi.fn(), connect: vi.fn() } }));
vi.mock('../../repositories/SmsSettingsRepository', () => ({
  SmsSettingsRepository: class {
    async findAll() { return rows; }
    async getActiveProvider() { return rows.find(r => r.is_active) ?? null; }
    async findByProvider(provider: string) { return rows.find(r => r.provider === provider) ?? null; }
    async findById(id: number) { return rows.find(r => r.id === id) ?? null; }
    async create(provider: string, config: Record<string, string>) {
      const row = { id: rows.length + 1, provider, is_active: false, config };
      rows.push(row);
      return row;
    }
    async update(id: number, config: Record<string, string>) {
      const row = rows.find(r => r.id === id)!;
      row.config = config;
      return row;
    }
    async activate(id: number) { const row = rows.find(r => r.id === id)!; row.is_active = true; return row; }
  },
}));
vi.mock('../../utils/smsService', () => ({ smsService: { reloadProvider: vi.fn() } }));
vi.mock('../../utils/providers/TwilioProvider', () => ({
  TwilioProvider: class {
    constructor(config: Record<string, string>) { twilioConfigs.push(config); }
    async testConnection() { return { success: true, message: 'ok' }; }
  },
}));
vi.mock('../../utils/providers/SMSOProvider', () => ({
  SMSOProvider: class {
    constructor(config: Record<string, string>) { smsoConfigs.push(config); }
    async testConnection() { return { success: true, message: 'ok' }; }
  },
}));

import smsSettingsRoutes from '../smsSettings.routes';
import { config } from '../../config/env';

const sign = (permissions: string[]) => jwt.sign({ userId: 1, email: 'a@b.ro', roles: [], permissions }, config.jwt.secret);
const TOKEN = 'twilio-secret-token';
const KEY = 'smso-secret-key';

const app = express();
app.use(express.json());
app.use('/sms-settings', smsSettingsRoutes);
app.use((error: { statusCode?: number; message: string }, _req: Request, res: Response, _next: NextFunction) => {
  res.status(error.statusCode || 500).json({ success: false, message: error.message });
});

let server: ReturnType<typeof app.listen>;
let baseUrl: string;
beforeAll(async () => {
  server = app.listen(0);
  await new Promise<void>(resolve => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });

beforeEach(() => {
  rows.length = 0;
  twilioConfigs.length = 0;
  smsoConfigs.length = 0;
  rows.push(
    { id: 1, provider: 'twilio', is_active: true, config: { accountSid: 'AC1', authToken: TOKEN, phoneNumber: '+1' } },
    { id: 2, provider: 'smso', is_active: false, config: { apiKey: KEY, senderId: 'S1' } },
  );
});

const call = (method: string, path: string, body?: unknown) =>
  fetch(`${baseUrl}/sms-settings${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sign(['manage_settings'])}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

describe('SMS provider secrets', () => {
  it('are never in any response, which only says whether they are set', async () => {
    for (const path of ['', '/active', '/1', '/2']) {
      const text = await (await call('GET', path)).text();
      expect(text).not.toContain(TOKEN);
      expect(text).not.toContain(KEY);
    }
    const all = (await (await call('GET', '')).json()).data;
    expect(all[0].config).toMatchObject({ accountSid: 'AC1', authToken_set: true });
    expect(all[1].config).toMatchObject({ senderId: 'S1', apiKey_set: true });
    expect(all[0].config).not.toHaveProperty('authToken');
  });

  it('are not echoed by update, activate or create', async () => {
    for (const res of [
      await call('PUT', '/1', { config: { accountSid: 'AC2', authToken: '', phoneNumber: '+2' } }),
      await call('PUT', '/1/activate', {}),
    ]) {
      const text = await res.text();
      expect(res.status).toBe(200);
      expect(text).not.toContain(TOKEN);
    }
    rows.length = 0;
    const created = await call('POST', '', { provider: 'smso', config: { apiKey: 'brand-new-key', senderId: 'X' } });
    expect(created.status).toBe(201);
    expect(await created.text()).not.toContain('brand-new-key');
  });

  it('keep the saved value when saved blank, and a new value replaces it', async () => {
    await call('PUT', '/1', { config: { accountSid: 'AC2', authToken: '', phoneNumber: '+2' } });
    expect(rows[0].config).toEqual({ accountSid: 'AC2', authToken: TOKEN, phoneNumber: '+2' });
    await call('PUT', '/2', { config: { apiKey_set: true, apiKey: '  new-key  ', senderId: 'S2' } });
    expect(rows[1].config).toEqual({ apiKey: 'new-key', senderId: 'S2' });
  });

  it('are still used to test the connection when the form sends blanks', async () => {
    const res = await call('POST', '/test', { provider: 'twilio', config: { accountSid: 'AC1', authToken: '', phoneNumber: '+1' } });
    expect((await res.json()).success).toBe(true);
    expect(twilioConfigs[0].authToken).toBe(TOKEN);
    await call('POST', '/test', { provider: 'smso', config: { apiKey: '', senderId: 'S1' } });
    expect(smsoConfigs[0].apiKey).toBe(KEY);
  });

  it('are required when a provider is first created', async () => {
    rows.length = 0;
    const res = await call('POST', '', { provider: 'twilio', config: { accountSid: 'AC1', authToken: '', phoneNumber: '+1' } });
    expect(res.status).toBe(400);
  });

  it('stay behind manage_settings', async () => {
    const res = await fetch(`${baseUrl}/sms-settings`, { headers: { Authorization: `Bearer ${sign([])}` } });
    expect(res.status).toBe(403);
  });
});
