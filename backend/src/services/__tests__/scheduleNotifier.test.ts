import { captureQueue } from './queueCapture';
import { dispatch } from '../notifications/dispatch';
import { defaults } from '../approvalRules';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../config/database', () => ({ pool: { query: vi.fn() } }));

import { MyScheduleEntry } from '../mySchedules';
import { createScheduleNotifier } from '../scheduleNotifier';

const e = (date: string): MyScheduleEntry => ({ date, service: 'Dimineata', kind: 'preaching', role: 'Predică', roleKey: 'rt:1' });
const account = (userId: number, email: string, on: Partial<{ email_on: boolean; push_on: boolean; sms_on: boolean }> = {}) =>
  ({ userId, email, email_on: true, push_on: true, sms_on: true, ...on });

function setup(recipients: Map<number, { memberId: number; phone: string | null; accounts: ReturnType<typeof account>[] }>) {
  const deps = {
    recipients: { forMembers: vi.fn(async () => recipients) },
    send: dispatch, settings: async () => ({ group: false, rules: defaults }),
  };
  return { ...captureQueue(), notifier: createScheduleNotifier(deps) };
}

describe('scheduleNotifier', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sends a first publish at once on every chosen channel', async () => {
    const { channel, notifier } = setup(new Map([[7, { memberId: 7, phone: '0712345678', accounts: [account(1, 'a@example.test')] }]]));
    await notifier.send('preaching', [{ memberId: 7, added: [e('2026-12-06')], removed: [] }], new Set([7]));
    expect(channel('email')[0][0]).toMatchObject({ to: 'a@example.test', subject: 'Programare: Predică și Îndemn', text: expect.stringContaining('6 decembrie') });
    expect(channel('push')[0][0]).toMatchObject({ userId: 1, message: expect.objectContaining({ title: 'Ați fost programat să slujiți' }) });
    expect(channel('sms')[0][0]).toMatchObject({ to: '+40712345678', text: expect.stringContaining('Programare: Predica') });
  });

  it('persists the five-minute SMS group while email goes out immediately', async () => {
    const { channel, notifier } = setup(new Map([[7, { memberId: 7, phone: '0712345678', accounts: [account(1, 'a@example.test')] }]]));
    await notifier.send('preaching', [{ memberId: 7, added: [e('2026-12-13')], removed: [e('2026-12-06')] }], new Set());
    await notifier.send('preaching', [{ memberId: 7, added: [e('2026-12-20')], removed: [] }], new Set());
    expect(channel('email').map(([, options]) => options)).toEqual([{}, {}]);
    expect(channel('sms').map(([, options]) => options)).toEqual(Array(2).fill({ delay: 300, batch: 'schedule:7' }));
  });

  it('sends one SMS and one email per distinct address for a member with two accounts', async () => {
    const { channel, notifier } = setup(new Map([[7, { memberId: 7, phone: '0712345678', accounts: [
      account(1, 'a@example.test'), account(2, 'A@example.test'), account(3, 'b@example.test'),
    ] }]]));
    await notifier.send('preaching', [{ memberId: 7, added: [e('2026-12-06')], removed: [] }], new Set([7]));
    expect(channel('email')).toHaveLength(2);
    expect(channel('push').map(([job]) => job.userId)).toEqual([1, 2, 3]);
    expect(channel('sms')).toHaveLength(1);
  });

  it('follows each account\'s choices and skips SMS without a phone', async () => {
    const { channel, notifier } = setup(new Map([
      [7, { memberId: 7, phone: null, accounts: [account(1, 'a@example.test')] }],
      [8, { memberId: 8, phone: '0712345679', accounts: [account(2, 'b@example.test', { email_on: false, push_on: false, sms_on: false })] }],
    ]));
    await notifier.send('preaching', [
      { memberId: 7, added: [e('2026-12-06')], removed: [] },
      { memberId: 8, added: [e('2026-12-06')], removed: [] },
      { memberId: 9, added: [e('2026-12-06')], removed: [] },
    ], new Set([7, 8, 9]));
    expect(channel('email')).toHaveLength(1);
    expect(channel('push')).toHaveLength(1);
    expect(channel('sms')).toHaveLength(0);
  });

  it('does not mark a schedule as announced when persistence fails', async () => {
    const { enqueue, notifier } = setup(new Map([[7, { memberId: 7, phone: null, accounts: [account(1, 'a@example.test')] }]]));
    enqueue.mockRejectedValue(new Error('offline'));
    await expect(notifier.send('preaching', [{ memberId: 7, added: [e('2026-12-06')], removed: [] }], new Set([7]))).rejects.toThrow('offline');
  });
});
