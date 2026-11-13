import type { Client } from 'pg';
import { randomBytes } from 'crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

process.env.EMAIL_SETTINGS_ENCRYPTION_KEY = randomBytes(32).toString('hex');

const holder = vi.hoisted(() => ({ pool: null as null | import('pg').Pool }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { SmsSettingsRepository } from '../../repositories/SmsSettingsRepository';
import { SettingsService } from '../SettingsService';
import { readAISettings } from '../AIChatService';
import { sealStoredSecrets } from '../../setup/sealStoredSecrets';

const pg = new ThrowawayPostgres();
let db: Client;
let adminId: number;

const rawSms = async (provider: string) =>
  JSON.stringify((await db.query('SELECT config FROM sms_settings WHERE provider = $1', [provider])).rows[0].config);
const rawSetting = async (key: string) =>
  (await db.query('SELECT setting_value FROM church_settings WHERE setting_key = $1', [key])).rows[0]?.setting_value as string;

describe.skipIf(!binDir)('SMS and AI keys at rest', () => {
  beforeAll(async () => { await pg.start('999'); }, 180000);
  afterAll(async () => { await pg.stop(); });

  async function freshDb() {
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
    await db.query('DELETE FROM sms_settings');
    await db.query("DELETE FROM church_settings WHERE setting_key = 'ai_api_key'");
    adminId = (await db.query(
      `INSERT INTO users (email, password, is_active) VALUES ('admin@example.test', 'x', true) RETURNING id`
    )).rows[0].id;
  }

  it('stores SMS provider keys encrypted and gives them back in clear to the app', async () => {
    await freshDb();
    const repository = new SmsSettingsRepository();
    await repository.create('smso', { apiKey: 'smso-secret-key', senderId: 'Biserica' }, undefined);
    await repository.create('twilio', { accountSid: 'AC123', authToken: 'twilio-secret-token', phoneNumber: '+40700000000' }, undefined);

    expect(await rawSms('smso')).not.toContain('smso-secret-key');
    expect(await rawSms('twilio')).not.toContain('twilio-secret-token');
    expect((await repository.findByProvider('smso'))!.config).toMatchObject({ apiKey: 'smso-secret-key', senderId: 'Biserica' });
    const twilio = (await repository.findAll()).find(row => row.provider === 'twilio')!;
    expect(twilio.config).toMatchObject({ authToken: 'twilio-secret-token', accountSid: 'AC123' });

    const id = (await repository.findByProvider('smso'))!.id;
    await repository.update(id, { apiKey: 'smso-new-key', senderId: 'Biserica' }, undefined);
    expect(await rawSms('smso')).not.toContain('smso-new-key');
    await repository.activate(id, undefined);
    expect((await repository.getActiveProvider())!.config).toMatchObject({ apiKey: 'smso-new-key' });
  });

  it('stores the AI key encrypted and the assistant reads it in clear', async () => {
    await freshDb();
    await new SettingsService().updateSettings({ ai_provider: 'anthropic', ai_api_key: 'sk-ant-secret' }, adminId);

    expect(await rawSetting('ai_api_key')).not.toContain('sk-ant-secret');
    expect((await readAISettings()).apiKey).toBe('sk-ant-secret');
  });

  it('encrypts the keys an older version saved in clear, once, at startup', async () => {
    await freshDb();
    await db.query(`INSERT INTO church_settings (setting_key, setting_value) VALUES ('ai_api_key', 'sk-ant-old')`);
    await db.query(`INSERT INTO sms_settings (provider, config) VALUES ('smso', '{"apiKey":"smso-old","senderId":"B"}')`);

    await sealStoredSecrets();
    await sealStoredSecrets();

    expect(await rawSetting('ai_api_key')).not.toContain('sk-ant-old');
    expect(await rawSms('smso')).not.toContain('smso-old');
    expect((await readAISettings()).apiKey).toBe('sk-ant-old');
    expect((await new SmsSettingsRepository().findByProvider('smso'))!.config).toMatchObject({ apiKey: 'smso-old', senderId: 'B' });
  });
});
