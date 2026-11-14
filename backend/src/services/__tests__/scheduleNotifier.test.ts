import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));

import { MyScheduleEntry } from '../mySchedules';
import { createScheduleNotifier, SMS_GROUPING_MS } from '../scheduleNotifier';

const e = (date: string): MyScheduleEntry => ({ date, service: 'Dimineata', kind: 'preaching', role: 'Predică', roleKey: 'rt:1' });
const account = (userId: number, email: string, on: Partial<{ email_on: boolean; push_on: boolean; sms_on: boolean }> = {}) =>
  ({ userId, email, email_on: true, push_on: true, sms_on: true, ...on });

function setup(recipients: Map<number, { memberId: number; phone: string | null; accounts: ReturnType<typeof account>[] }>) {
  const deps = {
    recipients: { forMembers: vi.fn(async () => recipients) },
    email: { sendNotificationEmail: vi.fn(async () => undefined) },
    push: { sendToUsers: vi.fn(async () => ({ sent: 1, failed: 0 })) },
    sms: { sendMessage: vi.fn(async () => true) },
  };
  return { deps, notifier: createScheduleNotifier(deps) };
}

describe('scheduleNotifier', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('sends a first publish at once on every chosen channel', async () => {
    const { deps, notifier } = setup(new Map([[7, { memberId: 7, phone: '0712345678', accounts: [account(1, 'a@example.test')] }]]));
    await notifier.send('preaching', [{ memberId: 7, added: [e('2026-12-06')], removed: [] }], new Set([7]));
    expect(deps.email.sendNotificationEmail).toHaveBeenCalledWith('a@example.test', 'Programare: Predică și Îndemn', expect.stringContaining('6 decembrie'));
    expect(deps.push.sendToUsers).toHaveBeenCalledWith([1], expect.objectContaining({ title: 'Ați fost programat să slujiți' }));
    expect(deps.sms.sendMessage).toHaveBeenCalledWith('+40712345678', expect.stringContaining('Programare: Predica'));
  });

  it('groups change SMS for a few minutes into one message', async () => {
    const { deps, notifier } = setup(new Map([[7, { memberId: 7, phone: '0712345678', accounts: [account(1, 'a@example.test')] }]]));
    await notifier.send('preaching', [{ memberId: 7, added: [e('2026-12-13')], removed: [e('2026-12-06')] }], new Set());
    await vi.advanceTimersByTimeAsync(60 * 1000);
    await notifier.send('preaching', [{ memberId: 7, added: [e('2026-12-20')], removed: [] }], new Set());
    expect(deps.sms.sendMessage).not.toHaveBeenCalled();
    expect(deps.email.sendNotificationEmail).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(SMS_GROUPING_MS);
    expect(deps.sms.sendMessage).toHaveBeenCalledTimes(1);
    expect(deps.sms.sendMessage).toHaveBeenCalledWith('+40712345678', 'Programarea s-a schimbat: Predica, duminica 13 dec., Dimineata (+1 date). Detalii in aplicatie.');
  });

  it('sends one SMS and one email per distinct address for a member with two accounts', async () => {
    const { deps, notifier } = setup(new Map([[7, { memberId: 7, phone: '0712345678', accounts: [
      account(1, 'a@example.test'), account(2, 'A@example.test'), account(3, 'b@example.test'),
    ] }]]));
    await notifier.send('preaching', [{ memberId: 7, added: [e('2026-12-06')], removed: [] }], new Set([7]));
    expect(deps.email.sendNotificationEmail).toHaveBeenCalledTimes(2);
    expect(deps.push.sendToUsers).toHaveBeenCalledWith([1, 2, 3], expect.anything());
    expect(deps.sms.sendMessage).toHaveBeenCalledTimes(1);
  });

  it('follows each account\'s choices and skips SMS without a phone', async () => {
    const { deps, notifier } = setup(new Map([
      [7, { memberId: 7, phone: null, accounts: [account(1, 'a@example.test')] }],
      [8, { memberId: 8, phone: '0712345679', accounts: [account(2, 'b@example.test', { email_on: false, push_on: false, sms_on: false })] }],
    ]));
    await notifier.send('preaching', [
      { memberId: 7, added: [e('2026-12-06')], removed: [] },
      { memberId: 8, added: [e('2026-12-06')], removed: [] },
      { memberId: 9, added: [e('2026-12-06')], removed: [] },
    ], new Set([7, 8, 9]));
    expect(deps.email.sendNotificationEmail).toHaveBeenCalledTimes(1);
    expect(deps.push.sendToUsers).toHaveBeenCalledTimes(1);
    expect(deps.sms.sendMessage).not.toHaveBeenCalled();
  });

  it('never rejects when a channel fails', async () => {
    const { deps, notifier } = setup(new Map([[7, { memberId: 7, phone: '0712345678', accounts: [account(1, 'a@example.test')] }]]));
    deps.sms.sendMessage.mockRejectedValue(new Error('no provider'));
    deps.email.sendNotificationEmail.mockRejectedValue(new Error('smtp down'));
    await expect(notifier.send('preaching', [{ memberId: 7, added: [e('2026-12-06')], removed: [] }], new Set([7]))).resolves.toBeUndefined();
    expect(deps.push.sendToUsers).toHaveBeenCalled();
  });

  it('can flush pending SMS at once', async () => {
    const { deps, notifier } = setup(new Map([[7, { memberId: 7, phone: '0712345678', accounts: [account(1, 'a@example.test')] }]]));
    await notifier.send('preaching', [{ memberId: 7, added: [], removed: [e('2026-12-06')] }], new Set());
    await notifier.flushPendingSms();
    expect(deps.sms.sendMessage).toHaveBeenCalledTimes(1);
  });
});
