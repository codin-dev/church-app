import { describe, it, expect, vi } from 'vitest';

vi.mock('../SettingsService', () => ({ SettingsService: vi.fn(function SettingsService() { return {}; }) }));
vi.mock('../EmailSettingsService', () => ({ EmailSettingsService: vi.fn(function EmailSettingsService() { return {}; }) }));

import { EmailService } from '../EmailService';

function capture() {
  const service = new EmailService() as any;
  const sent: { subject: string; text: string; html: string }[] = [];
  service.send = vi.fn(async (_to: string, subject: string, text: string, html: string) => { sent.push({ subject, text, html }); });
  service.getChurchName = vi.fn(async () => 'Biserica');
  return { service: service as EmailService, sent };
}

describe('EmailService.sendPasswordResetEmail', () => {
  it('words an invitation as an invitation, valid for 7 days', async () => {
    const { service, sent } = capture();
    await service.sendPasswordResetEmail('a@b.ro', 'tok', 'Ana', { invitation: true, validForHours: 168 });
    expect(sent[0].subject).toContain('Invitație');
    expect(sent[0].text).toContain('valabil timp de 7 zile');
    expect(sent[0].html).toContain('<strong>7 zile</strong>');
    expect(sent[0].text).not.toContain('solicitat resetarea');
  });

  it('keeps the normal reset wording, valid for 1 hour', async () => {
    const { service, sent } = capture();
    await service.sendPasswordResetEmail('a@b.ro', 'tok', 'Ana');
    expect(sent[0].subject).toContain('Resetare Parolă');
    expect(sent[0].text).toContain('valabil timp de 1 oră');
  });
});
