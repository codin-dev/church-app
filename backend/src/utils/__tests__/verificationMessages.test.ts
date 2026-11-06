import { afterEach, describe, expect, it } from 'vitest';
import { verificationEmail, verificationSms } from '../verificationMessages';

describe('verification messages', () => {
  const frontendUrl = process.env.FRONTEND_URL;
  afterEach(() => { process.env.FRONTEND_URL = frontendUrl; });

  it('names the church and the purpose, fits one plain SMS and ends with the autofill line', () => {
    process.env.FRONTEND_URL = 'https://biserica-exemplu.ro/';
    const sms = verificationSms('Biserica Exemplu din Localitatea Exemplu', '216940', 'account_claim');

    expect(sms).toBe(
      'Biserica Exemplu din Localitatea Exemplu: codul pentru activarea contului este 216940. Valabil 10 minute. Nu il da nimanui.\n\n@biserica-exemplu.ro #216940'
    );
    expect(sms.length).toBeLessThanOrEqual(160);
    expect(sms).toMatch(/^[\x20-\x7e\n]+$/);
  });

  it('leaves the autofill line out without a public site address', () => {
    process.env.FRONTEND_URL = 'http://localhost:3001';
    expect(verificationSms('Biserica', '123456', 'certificate')).not.toContain('@');
  });

  it('puts the code and purpose in the email subject and escapes the church name', () => {
    const { subject, text, html } = verificationEmail('Biserica <Exemplu>', '123456', 'certificate');
    expect(subject).toBe('123456 este codul pentru cererea de adeverință - Biserica <Exemplu>');
    expect(text).toContain('Codul pentru cererea de adeverință pe site-ul Biserica <Exemplu> este: 123456');
    expect(html).toContain('Biserica &lt;Exemplu&gt;');
    expect(html).not.toContain('<Exemplu>');
  });
});
