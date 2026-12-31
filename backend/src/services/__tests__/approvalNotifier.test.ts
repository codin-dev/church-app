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
  const push = { sendToUsers: vi.fn() };
  const email = { sendNotificationEmail: vi.fn(), sendRequestUpdate: vi.fn() };
  const sms = { sendMessage: vi.fn() };
  const notifier = createApprovalNotifier({
    settings: { read: async () => settings, url: path => 'https://example.com' + path }, recipients, push, email, sms,
  });
  return { ...notifier, settings, recipients, push, email, sms };
}

describe('approval alerts', () => {
  afterEach(() => vi.useRealTimers());

  it('routes by permission, deduplicates contacts, and isolates provider failures', async () => {
    const { notifyApprovers, recipients, settings, push, email, sms } = setup();
    settings.rules[0].sms = true;
    settings.rules[0].text = 'Verificați cererea';
    email.sendNotificationEmail.mockRejectedValueOnce(new Error());
    await notifyApprovers('account');
    expect(recipients.approvers).toHaveBeenCalledWith('approve_account_claims');
    expect(push.sendToUsers).toHaveBeenCalledWith([1, 3], expect.objectContaining({ url: '/dashboard/account-claims' }));
    expect(email.sendNotificationEmail).toHaveBeenCalledTimes(2);
    expect(sms.sendMessage).toHaveBeenCalledExactlyOnceWith('+40722000001', 'Verificați cererea');
  });

  it('delivers every submission separately when grouping is off', async () => {
    const { notifyApprovers, push } = setup();
    await notifyApprovers('registration');
    await notifyApprovers('registration');
    expect(push.sendToUsers).toHaveBeenCalledTimes(2);
  });

  it('flushes additional events after one minute with fresh permissions', async () => {
    vi.useFakeTimers();
    const { notifyApprovers, settings, recipients, push } = setup();
    settings.group = true;
    await notifyApprovers('baptism');
    await notifyApprovers('baptism');
    await notifyApprovers('baptism');
    expect(push.sendToUsers).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60000);
    expect(recipients.approvers).toHaveBeenCalledTimes(2);
    expect(push.sendToUsers.mock.calls[1][1].body).toMatch(/^\(2\)/);
  });

  it('sends a public decision only to the verified contact without staff links', async () => {
    const { notifyApplicant, push, sms, email, recipients } = setup();
    await notifyApplicant({ form: 'publicCertificate', channel: 'phone', contact: '0722000001', id: 42 }, 'rejected');
    expect(sms.sendMessage).toHaveBeenCalledWith('+40722000001', expect.stringContaining('#42'));
    expect(push.sendToUsers).not.toHaveBeenCalled();
    expect(email.sendRequestUpdate).not.toHaveBeenCalled();
    expect(recipients.approvers).not.toHaveBeenCalled();
  });

  it('uses the submitting account for member decisions and honors disabled channels', async () => {
    const { notifyApplicant, settings, recipients, email, push } = setup();
    settings.rules.find(rule => rule.id === 'certificate.approved')!.email = false;
    await notifyApplicant({ form: 'certificate', userId: 1 }, 'approved');
    expect(recipients.requester).toHaveBeenCalledWith(1);
    expect(push.sendToUsers).toHaveBeenCalledWith([1], expect.objectContaining({ url: '/dashboard/requests' }));
    expect(email.sendNotificationEmail).not.toHaveBeenCalled();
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
