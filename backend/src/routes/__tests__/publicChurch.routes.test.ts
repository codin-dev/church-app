import fs from 'fs';
import path from 'path';
import { AddressInfo } from 'net';
import express from 'express';
import helmet from 'helmet';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { poolQuery, uploads } = vi.hoisted(() => {
  const dir = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'public-church-'));
  process.env.UPLOAD_DIR = dir;
  return { poolQuery: vi.fn(), uploads: dir };
});
vi.mock('../../config/database', () => ({ pool: { query: poolQuery, connect: vi.fn() } }));

import sharp from 'sharp';
import publicChurchRoutes from '../publicChurch.routes';

const app = express();
// As in index.ts: helmet's default is Cross-Origin-Resource-Policy: same-origin
app.use(helmet());
app.use('/public/church', publicChurchRoutes);

let server: ReturnType<typeof app.listen>;
let baseUrl: string;

beforeAll(async () => {
  server = app.listen(0);
  await new Promise<void>(resolve => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close(e => (e ? reject(e) : resolve())));
  fs.rmSync(uploads, { recursive: true, force: true });
});

beforeEach(() => {
  vi.clearAllMocks();
  poolQuery.mockImplementation(async (sql: string) => {
    if (sql.includes('INSERT INTO public_api_rate_limits')) {
      return { rows: [{ request_count: 1, window_started_at: new Date() }] };
    }
    if (sql.includes('church_settings')) {
      return { rows: [
        { setting_key: 'church_name', setting_value: 'Biserica Exemplu' },
        { setting_key: 'senior_pastor_member_id', setting_value: '12' },
      ] };
    }
    return { rows: [] };
  });
});

describe('GET /public/church', () => {
  it('does not require authentication', async () => {
    const res = await fetch(`${baseUrl}/public/church`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.name).toBe('Biserica Exemplu');
    expect(Object.keys(body.data).sort()).toEqual([
      'accentColor', 'address', 'commitments', 'disabledModules', 'leaderTitle', 'leaderTitlePlural',
      'locality', 'logoUrl', 'name', 'primaryColor', 'shortName',
    ]);
  });
});

describe('church logo and icons', () => {
  const logoFile = () => path.join(uploads, 'branding', 'logo.png');

  it('serves 404 for the logo and icons without a logo', async () => {
    fs.rmSync(path.join(uploads, 'branding'), { recursive: true, force: true });
    expect((await fetch(`${baseUrl}/public/church/logo`)).status).toBe(404);
    expect((await fetch(`${baseUrl}/public/church/icon/192`)).status).toBe(404);
  });

  it('serves the logo and exact-size icons with a cache header', async () => {
    fs.mkdirSync(path.dirname(logoFile()), { recursive: true });
    fs.writeFileSync(logoFile(), await sharp({ create: { width: 300, height: 300, channels: 4, background: '#ff0000' } }).png().toBuffer());

    const logo = await fetch(`${baseUrl}/public/church/logo`);
    expect(logo.status).toBe(200);
    expect(logo.headers.get('content-type')).toBe('image/png');

    for (const [variant, size] of [['192', 192], ['512', 512], ['maskable-512', 512], ['180', 180], ['64', 64]] as const) {
      const res = await fetch(`${baseUrl}/public/church/icon/${variant}`);
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('public, max-age=86400');
      const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
      expect([meta.width, meta.height]).toEqual([size, size]);
    }
  });

  it('lets other origins embed the logo and icons, while the rest keeps helmet\'s same-origin policy', async () => {
    fs.mkdirSync(path.dirname(logoFile()), { recursive: true });
    fs.writeFileSync(logoFile(), await sharp({ create: { width: 300, height: 300, channels: 4, background: '#ff0000' } }).png().toBuffer());
    for (const url of ['logo', 'icon/192', 'icon/maskable-512']) {
      expect((await fetch(`${baseUrl}/public/church/${url}`)).headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    }
    expect((await fetch(`${baseUrl}/public/church`)).headers.get('cross-origin-resource-policy')).toBe('same-origin');
  });

  it('refuses an unknown icon variant', async () => {
    expect((await fetch(`${baseUrl}/public/church/icon/999`)).status).toBe(404);
  });
});
