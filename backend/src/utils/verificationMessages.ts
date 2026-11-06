/**
 * Wording of the one-time codes sent by SMS and email. Messages name the church and say what
 * the code is for, which helps both the person and spam filters tell them from phishing.
 */
import { publicUrlConfig } from '../config/publicUrl';
import { displayChurchName } from './churchName';

export type VerificationPurpose = 'certificate' | 'account_claim';

const purposeText: Record<VerificationPurpose, string> = {
  account_claim: 'activarea contului',
  certificate: 'cererea de adeverință',
};

/** The site's host for the origin-bound line that lets phones and browsers fill the code in. */
function siteHost(): string | null {
  try {
    const host = new URL(publicUrlConfig().frontendUrl).hostname;
    return host && host !== 'localhost' && !/^[\d.]+$/.test(host) ? host : null;
  } catch {
    return null;
  }
}

/**
 * One SMS (at most 160 GSM characters, without diacritics). The last line follows the
 * origin-bound one-time-code format (`@host #code`) read by Android and iOS for autofill.
 */
export function verificationSms(churchName: string, code: string, purpose: VerificationPurpose): string {
  const name = displayChurchName(churchName.trim().slice(0, 40));
  const host = siteHost();
  const text = `${name}: codul pentru ${purposeText[purpose]} este ${code}. Valabil 10 minute. Nu il da nimanui.`;
  return withoutDiacritics(host ? `${text}\n\n@${host} #${code}` : text);
}

/** ș, ț, ă, â, î to plain letters: one diacritic makes an SMS UCS-2, 70 characters a part. */
function withoutDiacritics(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function verificationEmail(
  churchName: string,
  code: string,
  purpose: VerificationPurpose
): { subject: string; text: string; html: string } {
  const what = purposeText[purpose];
  const subject = `${code} este codul pentru ${what} - ${churchName}`;
  const text = [
    `Bună ziua,`,
    '',
    `Codul pentru ${what} pe site-ul ${churchName} este: ${code}`,
    '',
    'Codul este valabil 10 minute. Nu îl comunica nimănui: echipa bisericii nu îți va cere niciodată acest cod.',
    'Dacă nu ai cerut tu acest cod, poți ignora mesajul.',
    '',
    churchName,
  ].join('\n');
  const name = escapeHtml(churchName);
  const html = `<!doctype html>
<html lang="ro">
<head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:24px">
<p style="margin:0 0 12px">Bună ziua,</p>
<p style="margin:0 0 16px">Codul pentru ${escapeHtml(what)} pe site-ul ${name} este:</p>
<p style="margin:0 0 16px;font-size:28px;font-weight:bold;letter-spacing:6px">${escapeHtml(code)}</p>
<p style="margin:0 0 12px">Codul este valabil 10 minute. Nu îl comunica nimănui: echipa bisericii nu îți va cere niciodată acest cod.</p>
<p style="margin:0 0 16px;color:#475569">Dacă nu ai cerut tu acest cod, poți ignora mesajul.</p>
<p style="margin:0;color:#475569">${name}</p>
</div>
</body>
</html>`;
  return { subject, text, html };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] || character);
}
