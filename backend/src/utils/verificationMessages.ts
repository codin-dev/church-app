import { createHmac } from 'crypto';
import { config } from '../config/env';
import { defaults, Rule } from '../services/approvalRules';
import { formatted } from '../services/notifications/rules';
/**
 * Wording of the one-time codes sent by SMS and email. Messages name the church and say what
 * the code is for, which helps both the person and spam filters tell them from phishing.
 */
import { publicUrlConfig } from '../config/publicUrl';
import { displayChurchName } from './churchName';

export type VerificationPurpose = 'certificate' | 'account_claim';

// The delivery job stores only a challenge id. Its seed never leaves the server.
export function challengeCode(seed: string): string {
  const digest = createHmac('sha256', config.publicCertificate.verificationSecret).update(`otp:${seed}`).digest('hex');
  return (100000 + parseInt(digest.slice(0, 12), 16) % 900000).toString();
}

/** The site's host for the origin-bound line that lets phones and browsers fill the code in. */
export function siteHost(): string | null {
  try {
    const host = new URL(publicUrlConfig().frontendUrl).hostname;
    return host && host !== 'localhost' && !/^[\d.]+$/.test(host) ? host : null;
  } catch {
    return null;
  }
}

/**
 * Transliterate Romanian diacritics for GSM. The last line follows the
 * origin-bound one-time-code format (`@host #code`) read by Android and iOS for autofill.
 */
export function verificationSms(churchName: string, code: string, purpose: VerificationPurpose, rules: Rule[] = defaults): string {
  const name = displayChurchName(churchName.trim().slice(0, 40));
  const host = siteHost();
  const { text } = formatted(rules, purpose === 'certificate' ? 'certificateCode' : purpose,
    { church: name, code, validity: '10 minute' });
  return withoutDiacritics(host ? `${text}\n\n@${host} #${code}` : text);
}

/** ș, ț, ă, â, î to plain letters: one diacritic makes an SMS UCS-2, 70 characters a part. */
function withoutDiacritics(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function verificationEmail(
  churchName: string,
  code: string,
  purpose: VerificationPurpose,
  rules: Rule[] = defaults
): { subject: string; text: string; html: string } {
  const { subject, message: text } = formatted(rules, purpose === 'certificate' ? 'certificateCode' : purpose,
    { church: churchName, code, validity: '10 minute' });
  const html = '<p>' + escapeHtml(text).replace(/\n/g, '<br>').replace(code, '<strong>' + escapeHtml(code) + '</strong>') + '</p>';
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
