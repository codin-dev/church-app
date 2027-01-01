import { DeliveryRejected } from '../../utils/deliveryError';
import { inTransaction } from '../../access/transaction';
import { randomBytes, randomUUID } from 'crypto';
import type { Client, Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThrowawayPostgres, binDir } from '../../test/throwawayPostgres';
import { notifyLogin } from '../notifications/login';
import { insertUser } from '../../test/pgFixtures';
import { NotificationQueueRepository, queue } from '../../repositories/NotificationQueueRepository';
import { DeliveryEligibility } from '../../repositories/DeliveryEligibility';
import { createDeliveryHandler, processOne } from '../notifications/worker';
import { readRules } from '../notifications/rules';
import { ApprovalAlertSettings } from '../ApprovalAlertSettings';
import { EmailService } from '../EmailService';
import { PublicCertificateRequestService } from '../PublicCertificateRequestService';
import { insertMember } from '../../test/pgFixtures';
import { challengeCode } from '../../utils/verificationMessages';

const holder = vi.hoisted(() => ({ pool: null as Pool | null }));
vi.mock('../../config/database', () => ({
  pool: {
    query: (...args: unknown[]) => (holder.pool!.query as (...a: unknown[]) => unknown)(...args),
    connect: () => holder.pool!.connect(),
  },
}));

const pg = new ThrowawayPostgres();
let db: Client;
const email = { sendRequestUpdate: vi.fn(), sendHtmlEmail: vi.fn(), sendCertificateVerificationCode: vi.fn() };
const sms = { sendVerificationCode: vi.fn(), sendMessage: vi.fn() };
const push = { getPublicKey: () => 'test', sendToUsers: vi.fn() };
const checks = new DeliveryEligibility();
const deliver = createDeliveryHandler({ email, sms, push, settings: readRules, checks, church: async () => 'Biserica' });
const message = { channel: 'email' as const, to: 'recipient@example.test', subject: 'Test', text: 'Confidential message' };
const due = () => db.query("UPDATE notification_queue SET available_at = now() - interval '1 second'");

describe.skipIf(!binDir)('persistent delivery', () => {
  beforeAll(async () => {
    vi.stubEnv('EMAIL_SETTINGS_ENCRYPTION_KEY', randomBytes(32).toString('hex'));
    await pg.start('102');
  }, 120000);
  afterAll(async () => { vi.unstubAllEnvs(); await pg.stop(); });
  beforeEach(async () => {
    vi.resetAllMocks();
    const fresh = await pg.freshDb();
    db = fresh.db;
    holder.pool = fresh.pool;
  });

  it('redacts vocal parts in previously rendered singing deliveries', async () => {
    const allowed = vi.spyOn(checks, 'allowed').mockResolvedValue(true);
    try {
      const begin = async () => {};
      const text = 'Cântări – Acompaniament și voce de fundal';
      await deliver([{ ...message, ruleId: 'scheduleChange', text }], 1, begin);
      expect(email.sendRequestUpdate).toHaveBeenCalledWith(message.to, message.subject, 'Cântări – Acompaniament și voce');
      sms.sendMessage.mockResolvedValue(true);
      await deliver([{ channel: 'sms', ruleId: 'singing', to: 'test', text: 'Cantari - Voce principala' }], 1, begin);
      expect(sms.sendMessage).toHaveBeenCalledWith('test', 'Cantari - Voce');
      await deliver([{ channel: 'push', ruleId: 'singing', userId: 7, deviceId: 1,
        message: { title: 'Test', body: 'Cântări – Voce principală' } }], 1, begin);
      expect(push.sendToUsers).toHaveBeenCalledWith([7], { title: 'Test', body: 'Cântări – Voce' }, 1);
    } finally { allowed.mockRestore(); }
  });

  it('encrypts contact and body, claims once and recovers a crashed worker with a fenced lease', async () => {
    await queue.enqueue(message);
    const stored = JSON.stringify((await db.query('SELECT * FROM notification_queue')).rows);
    expect(stored).not.toContain(message.to);
    expect(stored).not.toContain(message.text);
    const leases = (await Promise.all([queue.take(), queue.take()])).filter(Boolean);
    expect(leases).toHaveLength(1);
    await db.query("UPDATE notification_queue SET lease_until = now() - interval '1 second'");
    const restarted = new NotificationQueueRepository();
    const next = await restarted.take();
    expect(next?.attempts).toBe(2);
    expect(restarted.decode(next!)).toEqual([message]);
    expect(await queue.beginDispatch(leases[0]!)).toBe(false);
    await queue.complete(leases[0]!);
    expect((await queue.counts()).processing).toBe(1);
    await restarted.complete(next!);
    expect((await queue.counts()).processing).toBe(0);
  });

  it('delays retries and deletes the job after success', async () => {
    await queue.enqueue(message);
    email.sendRequestUpdate.mockRejectedValueOnce(new DeliveryRejected('offline'));
    await processOne(queue, deliver);
    expect(await processOne(queue, deliver)).toBe(false);
    await due();
    expect(await processOne(queue, deliver)).toBe(true);
    expect(email.sendRequestUpdate).toHaveBeenCalledTimes(2);
    expect(await queue.counts()).toEqual({ pending: 0, processing: 0, failed: 0 });
  });

  it('treats a false provider response as a failure, keeps failed jobs recoverable until expiration', async () => {
    sms.sendMessage.mockResolvedValue(false);
    await queue.enqueue({ channel: 'sms', to: '+40722000001', text: 'Test' });
    for (let i = 0; i < 6; i++) { await due(); await processOne(queue, deliver); }
    expect(sms.sendMessage).toHaveBeenCalledTimes(5);
    expect((await queue.counts()).failed).toBe(1);
    expect((await queue.review())[0].retryable).toBe(true);
    await db.query("UPDATE notification_queue SET expires_at = now()");
    await queue.cleanup();
    expect((await db.query('SELECT payloads FROM notification_queue')).rows[0].payloads).toEqual([]);
    await db.query("UPDATE notification_queue SET failed_at = now() - interval '8 days'");
    await queue.cleanup();
    expect((await queue.counts()).failed).toBe(0);
  });

  it('rolls back both the business change and earlier jobs on an enqueue failure', async () => {
    await expect(inTransaction(async client => {
      await client.query("INSERT INTO notification_windows VALUES ('test', now())");
      await queue.enqueue(message);
      await queue.enqueue({ ...message, channel: 'invalid' } as never);
    })).rejects.toThrow();
    expect((await queue.counts()).pending).toBe(0);
    expect((await db.query('SELECT * FROM notification_windows')).rowCount).toBe(0);
  });

  it('never retries an accepted SMS after losing the acknowledgement', async () => {
    await queue.enqueue({ channel: 'sms', to: '+40722000001', text: 'Test' });
    sms.sendMessage.mockResolvedValue(true);
    const worker = new NotificationQueueRepository();
    vi.spyOn(worker, 'complete').mockRejectedValueOnce(new Error('crash'));
    await expect(processOne(worker, deliver)).rejects.toThrow('crash');
    await db.query("UPDATE notification_queue SET lease_until = now() - interval '1 second'");
    expect(await processOne(queue, deliver)).toBe(false);
    const [item] = await queue.review();
    expect(item.uncertain).toBe(true);
    expect(await queue.resolve(item.token, false)).toBe(true);
    expect(await queue.resolve(item.token, true)).toBe(false);
    expect(sms.sendMessage).toHaveBeenCalledTimes(1);
  });

  it('holds a timeout and permits only one verified retry across concurrent reviewers', async () => {
    await queue.enqueue({ channel: 'sms', to: '+40722000001', text: 'Test' });
    sms.sendMessage.mockRejectedValueOnce(new Error('timeout')).mockResolvedValue(true);
    await processOne(queue, deliver);
    await db.query("UPDATE notification_queue SET lease_until = now() - interval '1 second'");
    const [item] = await queue.review();
    expect(await queue.take()).toBeUndefined();
    const results = await Promise.all([queue.resolve(item.token, true), queue.resolve(item.token, true)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    await Promise.all([processOne(queue, deliver), processOne(queue, deliver)]);
    expect(sms.sendMessage).toHaveBeenCalledTimes(2);
  });

  it('never folds a new message into an expired batch after downtime', async () => {
    await queue.enqueue(message, { batch: 'a', ttl: -1 });
    await queue.enqueue(message, { batch: 'a', delay: 60 });
    await queue.cleanup();
    await due();
    await processOne(queue, deliver);
    expect(email.sendRequestUpdate).toHaveBeenCalledExactlyOnceWith(message.to, 'Test', message.text);
  });

  it('does not enqueue another verification SMS while a send is unconfirmed', async () => {
    await insertMember(db, 'Ana', '0722000001');
    const service = new PublicCertificateRequestService();
    const send = () => service.sendVerificationCode('phone', '0722000001', '127.0.0.1');
    const { challengeId } = await send();
    sms.sendVerificationCode.mockRejectedValueOnce(new Error('timeout'));
    await processOne(queue, deliver);
    await db.query("UPDATE certificate_request_verifications SET last_sent_at = now() - interval '2 minutes'");
    expect(await send()).toEqual({ challengeId, reused: true, resent: false });
    expect((await db.query('SELECT id FROM notification_queue')).rowCount).toBe(1);
    expect(sms.sendVerificationCode).toHaveBeenCalledTimes(1);
  });

  it('groups messages across processes without moving the first deadline', async () => {
    expect(await queue.window('account')).toBe(0);
    expect(await new NotificationQueueRepository().window('account')).toBeGreaterThan(0);
    await queue.enqueue(message, { delay: 60, batch: 'a' });
    await queue.enqueue(message, { delay: 300, batch: 'a' });
    expect(await queue.take()).toBeUndefined();
    await due();
    await processOne(queue, deliver);
    expect(email.sendRequestUpdate).toHaveBeenCalledExactlyOnceWith(message.to, '(2) Test', message.text);
  });

  it('honors permission removal and opt-out between enqueue and dispatch', async () => {
    const userId = await insertUser(db, message.to, null);
    await queue.enqueue({ ...message, userId, permission: 'view_agenda' });
    await processOne(queue, deliver);
    await queue.enqueue({ ...message, userId });
    await db.query('UPDATE users SET notify_email = false WHERE id = $1', [userId]);
    await processOne(queue, deliver);
    expect(email.sendRequestUpdate).not.toHaveBeenCalled();
  });

  it('uses the configured code template and cancels retries once the code was verified', async () => {
    const userId = await insertUser(db, message.to, null);
    await insertMember(db, 'Ana', '0722000001');
    const settings = new ApprovalAlertSettings();
    const draft = structuredClone(await settings.read());
    draft.rules.find(row => row.id === 'certificateCode')!.text = 'Test {code} - {validity}';
    await settings.save(draft, userId);
    sms.sendVerificationCode.mockResolvedValue(false);
    const { challengeId } = await new PublicCertificateRequestService().sendVerificationCode('phone', '0722000001', '127.0.0.1');
    const seed = (await db.query('SELECT code_seed FROM certificate_request_verifications WHERE id = $1', [challengeId])).rows[0].code_seed;
    await processOne(queue, deliver);
    expect(sms.sendVerificationCode).toHaveBeenCalledWith('+40722000001', challengeCode(seed),
      expect.stringContaining('Test ' + challengeCode(seed) + ' - 10 minute'));
    await db.query('UPDATE certificate_request_verifications SET verified_at = now() WHERE id = $1', [challengeId]);
    await due();
    await processOne(queue, deliver);
    expect(sms.sendVerificationCode).toHaveBeenCalledTimes(1);
  });

  it('never sends an expired challenge or spent password reset', async () => {
    await queue.enqueue({ channel: 'email', challenge: randomUUID(), purpose: 'certificate' }, { ttl: -1 });
    expect(await queue.take()).toBeUndefined();
    await queue.cleanup();
    await new EmailService().sendPasswordResetEmail(message.to, 'spent', 'Ana');
    await processOne(queue, deliver);
    expect(email.sendRequestUpdate).not.toHaveBeenCalled();
    expect(email.sendHtmlEmail).not.toHaveBeenCalled();
    expect((await queue.counts()).pending).toBe(0);
  });

  it('queues an optional login alert for that account alone and respects opt-out before retry', async () => {
    const userId = await insertUser(db, message.to, null);
    await notifyLogin(userId);
    expect((await queue.counts()).pending).toBe(0);
    const settings = new ApprovalAlertSettings();
    const draft = structuredClone(await settings.read());
    draft.rules.find(row => row.id === 'login')!.email = true;
    await settings.save(draft, userId);
    await notifyLogin(userId);
    email.sendRequestUpdate.mockRejectedValueOnce(new DeliveryRejected('offline'));
    await processOne(queue, deliver);
    expect(email.sendRequestUpdate).toHaveBeenCalledWith(message.to, 'Autentificare nouă în cont', expect.stringContaining('/dashboard/profile'));
    await db.query('UPDATE users SET notify_email = false WHERE id = $1', [userId]);
    await due();
    await processOne(queue, deliver);
    expect(email.sendRequestUpdate).toHaveBeenCalledTimes(1);
  });
});
