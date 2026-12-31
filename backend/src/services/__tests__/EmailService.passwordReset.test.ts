import { describe, it, expect, vi } from 'vitest';

vi.mock('../SettingsService', () => ({ SettingsService: vi.fn(function SettingsService() { return {}; }) }));
vi.mock('../EmailSettingsService', () => ({ EmailSettingsService: vi.fn(function EmailSettingsService() { return {}; }) }));

import { EmailService } from '../EmailService';

const { queue } = vi.hoisted(() => ({ queue: { enqueue: vi.fn() } }));
vi.mock('../../repositories/NotificationQueueRepository', () => ({ queue }));
vi.mock('../../repositories/ApprovalAlertRepository', () => ({
  ApprovalAlertRepository: class { async read() { return undefined; } },
}));
function capture() {
  const service = new EmailService();
  vi.spyOn(service as any, 'getChurchName').mockResolvedValue('Biserica');
  queue.enqueue.mockClear();
  return { service, sent: queue.enqueue.mock.calls };
}

describe('EmailService.sendPasswordResetEmail', () => {
  it('words an invitation as an invitation, valid for 7 days', async () => {
    const { service, sent } = capture();
    await service.sendPasswordResetEmail('a@b.ro', 'tok', 'Ana', { invitation: true, validForHours: 168 });
    expect(sent[0][0].subject).toContain('Invitație');
    expect(sent[0][0].text).toContain('valabil timp de 7 zile');
    expect(sent[0][0].html).toContain('<strong>7 zile</strong>');
    expect(sent[0][0].html).toContain('/reset-password?token=tok');
    expect(sent[0][0].resetHash).toMatch(/^[a-f0-9]{64}$/);
    expect(sent[0][0].text).not.toContain('solicitat resetarea');
  });

  it('keeps the normal reset wording, valid for 1 hour', async () => {
    const { service, sent } = capture();
    await service.sendPasswordResetEmail('a@b.ro', 'tok', 'Ana');
    expect(sent[0][0].subject).toContain('Resetare Parolă');
    expect(sent[0][0].text).toContain('valabil timp de 1 oră');
  });
});
