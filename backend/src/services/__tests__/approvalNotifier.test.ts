import { captureQueue } from './queueCapture';
import { dispatch } from '../notifications/dispatch';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApprovalNotifier } from '../approvalNotifier';
import { defaults, parseRules } from '../approvalRules';

function setup() {
  const people = [
    { id: 1, push: true, email: 'a@example.com', phone: '+40722000001' },
    { id: 2, push: false, email: 'A@example.com', phone: '0722000001' },
    { id: 3, push: true, email: 'b@example.com', phone: null },
  ];
  const settings = { group: false, rules: structuredClone(defaults) };
  const recipients = { approvers: vi.fn(async () => people), requester: vi.fn(async () => [people[0]]) };
  const capture = captureQueue();
  const window = vi.fn(async (_id: string) => 0);
  const notifier = createApprovalNotifier({ settings: { read: async () => settings }, recipients, send: dispatch, window });
  return { ...notifier, settings, recipients, ...capture, window };
}

describe('approval alerts', () => {
  afterEach(() => vi.restoreAllMocks());

  it('routes by permission, deduplicates contacts and queues each device separately', async () => {
    const { notifyApprovers, recipients, settings, channel } = setup();
    settings.rules[0].sms = true;
    settings.rules[0].text = 'Verificați cererea';
    await notifyApprovers('account');
    expect(recipients.approvers).toHaveBeenCalledWith('approve_account_claims');
    expect(channel('push').map(([job]) => job.userId)).toEqual([1, 3]);
    expect(channel('push')[0][0]).toMatchObject({ permission: 'approve_account_claims', message: { url: '/dashboard/account-claims' } });
    expect(channel('email')).toHaveLength(2);
    expect(channel('sms')).toHaveLength(1);
    expect(channel('sms')[0][0]).toMatchObject({ to: '+40722000001', text: 'Verificați cererea' });
  });

  it('delivers every submission separately when grouping is off', async () => {
    const { notifyApprovers, channel, window } = setup();
    await notifyApprovers('registration');
    await notifyApprovers('registration');
    expect(window).not.toHaveBeenCalled();
    expect(channel('push')).toHaveLength(4);
  });

  it('persists additional alerts under a per-device key and deadline', async () => {
    const { notifyApprovers, settings, channel, window } = setup();
    settings.group = true;
    window.mockResolvedValueOnce(0).mockResolvedValueOnce(36);
    await notifyApprovers('baptism');
    await notifyApprovers('baptism');
    expect(channel('push')[0][1]).toEqual({});
    expect(channel('push')[2][1]).toMatchObject({ delay: 36, batch: 'baptism:push:1' });
  });

  it('sends a public decision only to the verified contact without staff links', async () => {
    const { notifyApplicant, enqueue, recipients } = setup();
    await notifyApplicant({ form: 'publicCertificate', channel: 'phone', contact: '0722000001', id: 42 }, 'rejected');
    expect(enqueue).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      channel: 'sms', to: '+40722000001', text: expect.stringContaining('#42'),
    }), {});
    expect(recipients.approvers).not.toHaveBeenCalled();
  });

  it('uses the submitting account for member decisions and honors disabled channels', async () => {
    const { notifyApplicant, settings, recipients, enqueue } = setup();
    settings.rules.find(rule => rule.id === 'certificate.approved')!.email = false;
    await notifyApplicant({ form: 'certificate', userId: 1 }, 'approved');
    expect(recipients.requester).toHaveBeenCalledWith(1);
    expect(enqueue).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      userId: 1, channel: 'push', message: expect.objectContaining({ url: '/dashboard/requests' }),
    }), {});
  });

  it('rejects duplicate rules, public push and blank templates', () => {
    const { settings } = setup();
    const rules = settings.rules;
    rules[0].text = ' ';
    expect(() => parseRules(settings)).toThrow();
    rules[0].text = 'Text';
    rules[5].push = true;
    expect(() => parseRules(settings)).toThrow();
    rules[5].push = false;
    rules[1] = rules[0];
    expect(() => parseRules(settings)).toThrow();
  });
});
