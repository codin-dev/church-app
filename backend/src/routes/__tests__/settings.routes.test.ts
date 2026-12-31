import fs from 'fs';
import path from 'path';
import { AddressInfo } from 'net';
import express, { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { poolQuery, uploads } = vi.hoisted(() => {
  const dir = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'settings-routes-'));
  process.env.UPLOAD_DIR = dir;
  process.env.EMAIL_SETTINGS_ENCRYPTION_KEY = 'ab'.repeat(32);
  return { poolQuery: vi.fn(), uploads: dir };
});
vi.mock('../../access/accessCache', () => ({
  loadLiveAccess: async (c: { roles: string[]; permissions: string[] }) =>
    ({ roles: c.roles, permissions: c.permissions, isActive: true, sessionsRevokedAt: null }),
  invalidateAccess: () => {},
}));
vi.mock('../../config/database', () => ({
  pool: { query: poolQuery, connect: vi.fn(async () => ({ query: poolQuery, release: vi.fn() })) },
}));

import settingsRoutes from '../settings.routes';
import { config } from '../../config/env';
import { CacheProviderFactory } from '../../services/cache';
import { openSecret } from '../../utils/secretBox';

const sign = (permissions: string[]) => jwt.sign({ userId: 1, email: 'a@b.ro', roles: [], permissions }, config.jwt.secret);

const app = express();
app.use(express.json());
app.use('/settings', settingsRoutes);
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
afterAll(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()));
  fs.rmSync(uploads, { recursive: true, force: true });
});
beforeEach(() => {
  poolQuery.mockReset();
  poolQuery.mockResolvedValue({ rows: [] });
});

const upload = (bytes: Buffer, token: string | null, type = 'image/png') => {
  const form = new FormData();
  form.append('logo', new Blob([new Uint8Array(bytes)], { type }), 'logo.png');
  return fetch(`${baseUrl}/settings/logo`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
};

describe('logo endpoints', () => {
  it('requires manage_settings', async () => {
    const image = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#fff' } }).png().toBuffer();
    expect((await upload(image, null)).status).toBe(401);
    expect((await upload(image, sign(['view_members']))).status).toBe(403);
  });

  it('stores a valid image and bumps the version', async () => {
    const image = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#fff' } }).png().toBuffer();
    const res = await upload(image, sign(['manage_settings']));
    expect(res.status).toBe(200);
    expect(fs.existsSync(path.join(uploads, 'branding', 'logo.png'))).toBe(true);
    const versionWrite = poolQuery.mock.calls.find(([sql, params]) => String(sql).includes('INSERT INTO church_settings') && params[0] === 'church_logo_version');
    expect(versionWrite).toBeTruthy();
  });

  it('rejects a text file posing as a PNG and an image over 2 MB', async () => {
    const token = sign(['manage_settings']);
    expect((await upload(Buffer.from('not an image'), token)).status).toBe(400);
    const big = await upload(Buffer.alloc(2 * 1024 * 1024 + 10), token);
    expect(big.status).toBe(400);
    expect((await big.json()).message).toMatch(/2 MB/);
  });

  it('deletes the logo', async () => {
    const res = await fetch(`${baseUrl}/settings/logo`, { method: 'DELETE', headers: { Authorization: `Bearer ${sign(['manage_settings'])}` } });
    expect(res.status).toBe(200);
    expect(fs.existsSync(path.join(uploads, 'branding', 'logo.png'))).toBe(false);
  });
});

describe('PUT /settings', () => {
  it('refuses unknown keys with a 400', async () => {
    const res = await fetch(`${baseUrl}/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sign(['manage_settings'])}` },
      body: JSON.stringify({ nope: 'x' }),
    });
    expect(res.status).toBe(400);
  });
});

describe('the AI api key', () => {
  const SECRET = 'sk-test-secret-value';
  let store: Record<string, string>;

  beforeEach(async () => {
    store = { church_name: 'Biserica Exemplu', ai_provider: 'anthropic', ai_api_key: SECRET };
    await CacheProviderFactory.getProvider().deletePattern('church_settings:*');
    poolQuery.mockImplementation(async (sql: string, params?: string[]) => {
      if (String(sql).includes('INSERT INTO church_settings')) {
        store[params![0]] = params![1];
        return { rows: [] };
      }
      if (String(sql).includes('FROM church_settings')) {
        return { rows: Object.entries(store).map(([setting_key, setting_value]) => ({ setting_key, setting_value })) };
      }
      return { rows: [] };
    });
  });

  const get = (permissions: string[]) =>
    fetch(`${baseUrl}/settings`, { headers: { Authorization: `Bearer ${sign(permissions)}` } });
  const put = (body: Record<string, string>, permissions = ['manage_settings']) =>
    fetch(`${baseUrl}/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sign(permissions)}` },
      body: JSON.stringify(body),
    });

  it('is never returned to an authenticated user, who only learns that one is saved', async () => {
    const res = await get([]);
    const text = await res.text();
    expect(text).not.toContain(SECRET);
    const body = JSON.parse(text);
    expect(body.data).not.toHaveProperty('ai_api_key');
    expect(body.data.ai_api_key_set).toBe(true);
    expect(body.data.church_name).toBe('Biserica Exemplu');
  });

  it('reports that no key is saved when there is none', async () => {
    delete store.ai_api_key;
    expect((await (await get([])).json()).data.ai_api_key_set).toBe(false);
  });

  it('is not echoed back by a save either', async () => {
    const res = await put({ ai_model: 'm' });
    expect(await res.text()).not.toContain(SECRET);
  });

  it('is kept when the field is saved blank', async () => {
    expect((await put({ ai_provider: 'openai', ai_api_key: '' })).status).toBe(200);
    expect((await put({ ai_api_key: '   ' })).status).toBe(200);
    expect(store.ai_api_key).toBe(SECRET);
    expect(store.ai_provider).toBe('openai');
  });

  it('is replaced by a new value, which is not echoed back', async () => {
    const res = await put({ ai_api_key: 'sk-new-value' });
    expect(store.ai_api_key).not.toContain('sk-new-value');
    expect(openSecret(store.ai_api_key)).toBe('sk-new-value');
    const text = await res.text();
    expect(text).not.toContain('sk-new-value');
    expect(JSON.parse(text).data.ai_api_key_set).toBe(true);
  });

  it('is trimmed before it is stored', async () => {
    await put({ ai_api_key: '  sk-padded  ' });
    expect(openSecret(store.ai_api_key)).toBe('sk-padded');
  });

  it('cannot be read through the identity endpoint shape either', async () => {
    const res = await put({ ai_model: 'x' });
    expect(Object.keys((await res.json()).data)).not.toContain('ai_api_key');
  });
});

describe('approval alert settings', () => {
  const request = (permission: string, value?: unknown) => fetch(baseUrl + '/settings/approval-alerts', {
    method: value ? 'PUT' : 'GET',
    headers: { Authorization: 'Bearer ' + sign([permission]), 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  });

  it('requires settings permission for queue statistics', async () => {
    const res = await fetch(baseUrl + '/settings/notification-queue', {
      headers: { Authorization: 'Bearer ' + sign(['approve_certificates']) },
    });
    expect(res.status).toBe(403);
  });

  it('protects review decisions and rejects unverified retries', async () => {
    const review = (permission: string) => fetch(baseUrl + '/settings/notification-queue/resolve', {
      method: 'POST', headers: { Authorization: 'Bearer ' + sign([permission]), 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'retry' }),
    });
    expect((await review('approve_certificates')).status).toBe(403);
    expect((await review('manage_settings')).status).toBe(400);
  });

  it('only lets settings managers read and write rules', async () => {
    expect((await request('approve_certificates')).status).toBe(403);
    expect((await request('approve_certificates', {})).status).toBe(403);
  });

  it('validates all templates and persists only channels and texts', async () => {
    const { data } = await (await request('manage_settings')).json();
    expect(data.rules).toHaveLength(20 + data.templates.length);
    data.rules[0].subject = 'x\r\nBcc: other@example.com';
    expect((await request('manage_settings', data)).status).toBe(400);
    data.rules[0].subject = '  Mesaj nou  ';
    data.rules[0].permission = 'view_members';
    expect((await request('manage_settings', data)).status).toBe(200);
    const write = poolQuery.mock.calls.find(([, params]) => params?.[0] === 'approval_alerts' && params.length === 3);
    const stored = JSON.parse(write![1][1]);
    expect(stored.rules[0].subject).toBe('Mesaj nou');
    expect(stored.rules[0]).not.toHaveProperty('permission');
    expect(stored).not.toHaveProperty('events');
  });
});
