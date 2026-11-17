import { parseDocument } from 'htmlparser2';
import { ChildNode, Element, Text } from 'domhandler';
import { CertificateField, renderTemplate } from './certificateText';

/**
 * The texts of a data update request (see docs/superpowers/specs/2026-11-16-member-update-request-design.md).
 * "Short" texts go out by SMS and WhatsApp: plain text, fields written {prenume}. Email texts are editor HTML
 * with <span data-field="prenume"> fields, rendered like the certificate templates; their subject is plain text
 * with {prenume} fields.
 */

export type TemplateKey = 'short_no_account' | 'short_with_account' | 'email_no_account' | 'email_with_account';

export const TEMPLATE_KEYS: TemplateKey[] = ['short_no_account', 'short_with_account', 'email_no_account', 'email_with_account'];

export const isTemplateKey = (value: string): value is TemplateKey => (TEMPLATE_KEYS as string[]).includes(value);

export const isEmailKey = (key: TemplateKey): boolean => key.startsWith('email_');

export const MAX_SHORT = 1000;
export const MAX_SUBJECT = 200;
export const MAX_EMAIL_BODY = 50000;

export const UPDATE_REQUEST_FIELDS: CertificateField[] = [
  { key: 'prenume', label: 'Prenumele membrului' },
  { key: 'nume', label: 'Numele membrului' },
  { key: 'biserica', label: 'Numele bisericii' },
  { key: 'link_site', label: 'Adresa site-ului' },
  { key: 'link_activare', label: 'Linkul de activare a contului' },
  { key: 'secretar_nume', label: 'Numele secretarului' },
  { key: 'secretar_telefon', label: 'Telefonul secretarului' },
];

export type UpdateRequestValues = Record<
  'prenume' | 'nume' | 'biserica' | 'link_site' | 'link_activare' | 'secretar_nume' | 'secretar_telefon', string
>;

/** What the preview in Settings is filled with */
export const SAMPLE_VALUES: UpdateRequestValues = {
  prenume: 'Ana',
  nume: 'Popescu Ana',
  biserica: 'Biserica Exemplu',
  link_site: 'https://exemplu.ro',
  link_activare: 'https://exemplu.ro/claim-account',
  secretar_nume: 'Ion Ionescu',
  secretar_telefon: '0722 000 000',
};

/** In an email the links are buttons with these words */
const LINK_WORDS: Record<'link_activare' | 'link_site', string> = {
  link_activare: 'Activează contul',
  link_site: 'Intră în cont',
};

const BUTTON_STYLE =
  'display:inline-block;padding:10px 18px;background:#2563eb;color:#ffffff;border-radius:8px;text-decoration:none';

const escapeAttribute = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Fills the {field}s it knows; anything else in braces stays as typed. */
export function renderShort(text: string, values: UpdateRequestValues): string {
  return text.replace(/\{([a-z_]+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? values[key as keyof UpdateRequestValues] : match);
}

/** The email for one member: HTML with the links as buttons, and a plain-text part for clients without HTML. */
export function renderEmail(
  subject: string, bodyHtml: string, values: UpdateRequestValues
): { subject: string; html: string; text: string } {
  const tokens = Object.keys(LINK_WORDS).map((key, index) => ({ key: key as keyof typeof LINK_WORDS, token: `LINKTOKEN${index}X` }));
  let html = renderTemplate(bodyHtml, { ...values, ...Object.fromEntries(tokens.map(t => [t.key, t.token])) });
  for (const { key, token } of tokens) {
    html = html.split(token).join(
      `<a href="${escapeAttribute(values[key])}" style="${BUTTON_STYLE}">${LINK_WORDS[key]}</a>`);
  }
  const textValues = { ...values };
  for (const { key } of tokens) textValues[key] = `${LINK_WORDS[key]}: ${values[key]}`;
  return {
    subject: renderShort(subject, values).replace(/[\r\n]+/g, ''),
    html,
    text: htmlToText(renderTemplate(bodyHtml, textValues)),
  };
}

/** Paragraphs separated by a blank line, <br> as a new line, list items one per line. */
function htmlToText(html: string): string {
  const inline = (nodes: ChildNode[]): string => nodes.map(node => {
    if (node instanceof Text) return node.data;
    if (!(node instanceof Element)) return '';
    if (node.name === 'br') return '\n';
    if (node.name === 'ul' || node.name === 'ol') {
      return node.children.filter((c): c is Element => c instanceof Element).map(li => `- ${inline(li.children).trim()}`).join('\n');
    }
    return inline(node.children);
  }).join('');
  const document = parseDocument(html, { decodeEntities: true });
  return document.children.map(node => inline([node]).trim()).filter(Boolean).join('\n\n');
}

/** The phone as WhatsApp wants it: international digits, no plus (0722… → 40722…); null when too short to be a number. */
export function whatsappNumber(phone: string): string | null {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.startsWith('0')) digits = `4${digits}`;
  return digits.length >= 8 ? digits : null;
}

/** A click-to-chat link that opens WhatsApp with the text filled in; the sender presses send. */
export function whatsappUrl(phone: string, text: string): string | null {
  const number = whatsappNumber(phone);
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : null;
}
