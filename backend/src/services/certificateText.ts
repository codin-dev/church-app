import sanitizeHtml from 'sanitize-html';
import { parseDocument } from 'htmlparser2';
import { ChildNode, Element, Text } from 'domhandler';
import { findAll, removeElement, replaceElement, textContent } from 'domutils';
import render from 'dom-serializer';

/**
 * Certificate templates: the text each certificate type starts from, stored in certificate_templates
 * (one text for men, one for women) and edited in Settings with the rich text editor.
 *
 * A template is editor HTML with two kinds of marked spans:
 *   <span data-field="nume">Numele persoanei</span>  a field, replaced with the person's data
 *   <span data-optional="true">…</span>               an optional part, left out when a field in it is empty
 * A required field with no value prints MISSING_VALUE, so the gap is visible before the certificate is issued.
 * Paragraphs left with no text are removed.
 */

export type CertificateType = 'membership' | 'transfer' | 'sunday_school' | 'sunday_school_initial';
export type Gender = 'M' | 'F';

export const CERTIFICATE_TYPES: CertificateType[] = ['transfer', 'membership', 'sunday_school', 'sunday_school_initial'];

/** Who a certificate is about: a member (brother/sister) or a child (boy/girl), which names the two variants. */
export type Audience = 'member' | 'child';

export const CERTIFICATE_AUDIENCE: Record<CertificateType, Audience> = {
  transfer: 'member',
  membership: 'member',
  sunday_school: 'child',
  sunday_school_initial: 'child',
};

export interface CertificateField {
  key: string;
  label: string;
}

const MEMBER_FIELDS: CertificateField[] = [
  { key: 'nume', label: 'Numele persoanei' },
  { key: 'data_nasterii', label: 'Data nașterii' },
  { key: 'membru_din', label: 'Membru din (luna și anul)' },
  { key: 'perioada', label: 'Perioada de membru' },
  { key: 'data_botez', label: 'Data botezului' },
  { key: 'biserica_botez', label: 'Biserica botezului' },
];

const CHURCH_FIELDS: CertificateField[] = [
  { key: 'biserica', label: 'Numele bisericii noastre' },
  { key: 'adresa_biserica', label: 'Adresa bisericii' },
  { key: 'data', label: 'Data adeverinței' },
];

const CHILD_FIELDS: CertificateField[] = [
  { key: 'nume_copil', label: 'Numele copilului' },
  { key: 'scoala', label: 'Școala' },
  { key: 'clasa', label: 'Clasa' },
];

/** Fields each type's template can use, in the order the editor offers them. */
export const CERTIFICATE_FIELDS: Record<CertificateType, CertificateField[]> = {
  transfer: [...MEMBER_FIELDS, { key: 'biserica_transfer', label: 'Biserica la care se transferă' }, ...CHURCH_FIELDS],
  membership: [...MEMBER_FIELDS, ...CHURCH_FIELDS],
  sunday_school: [...CHILD_FIELDS, ...CHURCH_FIELDS],
  sunday_school_initial: [...CHILD_FIELDS, ...CHURCH_FIELDS],
};

const APPLICANT_FIELD: CertificateField = { key: 'nume', label: 'Numele solicitantului' };
const TODAY_FIELD: CertificateField = { key: 'data', label: 'Data cererii' };

/**
 * Fields each type's request (the form the member signs to ask for the certificate) can use.
 * The request speaks for the applicant, so its men's/women's text follows the applicant, not the child.
 */
export const REQUEST_FIELDS: Record<CertificateType, CertificateField[]> = {
  transfer: [APPLICANT_FIELD, { key: 'biserica_transfer', label: 'Biserica la care se transferă' }, CHURCH_FIELDS[0], TODAY_FIELD],
  membership: [APPLICANT_FIELD, { key: 'data_nasterii', label: 'Data nașterii' }, CHURCH_FIELDS[0], TODAY_FIELD],
  sunday_school: [APPLICANT_FIELD, ...CHILD_FIELDS, CHURCH_FIELDS[0], TODAY_FIELD],
  sunday_school_initial: [APPLICANT_FIELD, ...CHILD_FIELDS, CHURCH_FIELDS[0], TODAY_FIELD],
};

/** Printed where a required field has no value, e.g. a destination church not typed yet. */
export const MISSING_VALUE = '……………………';

export function isCertificateType(value: string): value is CertificateType {
  return (CERTIFICATE_TYPES as string[]).includes(value);
}

export function asGender(value: unknown): Gender | null {
  return value === 'M' || value === 'F' ? value : null;
}

const ROMANIAN_MONTHS = [
  'Ianuarie', 'Februarie', 'Martie', 'Aprilie', 'Mai', 'Iunie',
  'Iulie', 'August', 'Septembrie', 'Octombrie', 'Noiembrie', 'Decembrie',
];

export type DateValue = Date | string | null | undefined;

/**
 * Day, month and year of a DB date: a local-midnight Date from pg, or text as `yyyy-mm-dd` or `dd.mm.yyyy`
 * (baptism dates are free text, imported in either form). Null for anything else, never guessed.
 */
function dateParts(value: DateValue): { day: number; month: number; year: number } | null {
  if (!value) return null;
  if (typeof value === 'string') {
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
    if (iso) return { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) };
    const ro = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(value.trim());
    if (ro) return { year: Number(ro[3]), month: Number(ro[2]), day: Number(ro[1]) };
    return null;
  }
  if (isNaN(value.getTime())) return null;
  return { year: value.getFullYear(), month: value.getMonth() + 1, day: value.getDate() };
}

/** `Februarie 2021` */
export function monthYear(value: DateValue): string {
  const parts = dateParts(value);
  return parts ? `${ROMANIAN_MONTHS[parts.month - 1]} ${parts.year}` : '';
}

/** `01/07/1997`, or `01.07.1997` with another separator */
export function dayMonthYear(value: DateValue, separator = '/'): string {
  const parts = dateParts(value);
  if (!parts) return '';
  return [String(parts.day).padStart(2, '0'), String(parts.month).padStart(2, '0'), parts.year].join(separator);
}

/** Everything a template's fields can be filled from. */
export interface CertificateSubject {
  fullName?: string | null;
  birthDate?: DateValue;
  memberSince?: DateValue;
  baptismDate?: DateValue;
  baptismChurch?: string | null;
  transferToChurch?: string | null;
  childName?: string | null;
  schoolName?: string | null;
  className?: string | null;
  churchName: string;
  churchAddress?: string | null;
  /** Day the certificate is issued; a membership period ends here */
  issuedOn: Date;
}

/** Field values (plain text) for one certificate; an empty string means the value is missing. */
export function certificateValues(subject: CertificateSubject): Record<string, string> {
  const since = monthYear(subject.memberSince);
  const until = monthYear(subject.issuedOn);
  return {
    nume: subject.fullName?.trim() ?? '',
    data_nasterii: dayMonthYear(subject.birthDate),
    membru_din: since,
    perioada: since ? `în perioada ${since} - ${until}` : `până în ${until}`,
    // Free text in the member record: shown as written when it isn't a full date (e.g. only a year)
    data_botez: dayMonthYear(subject.baptismDate) || (typeof subject.baptismDate === 'string' ? subject.baptismDate.trim() : ''),
    biserica_botez: subject.baptismChurch?.trim() ?? '',
    biserica_transfer: subject.transferToChurch?.trim() ?? '',
    nume_copil: subject.childName?.trim() || subject.fullName?.trim() || '',
    scoala: subject.schoolName?.trim() ?? '',
    clasa: subject.className?.trim() ?? '',
    biserica: subject.churchName,
    adresa_biserica: subject.churchAddress?.trim() ?? '',
    data: dayMonthYear(subject.issuedOn, '.'),
  };
}

/** Data the template preview in Settings is filled with; names follow the variant previewed. */
export function sampleSubject(gender: Gender): Omit<CertificateSubject, 'churchName' | 'churchAddress' | 'issuedOn'> {
  return {
    ...SAMPLE_SUBJECT,
    fullName: gender === 'F' ? 'Popescu Ana' : 'Popescu Andrei',
    childName: gender === 'F' ? 'Popescu Maria' : 'Popescu Mihai',
  };
}

const SAMPLE_SUBJECT: Omit<CertificateSubject, 'churchName' | 'churchAddress' | 'issuedOn'> = {
  fullName: 'Popescu Andrei',
  birthDate: '1985-04-12',
  memberSince: '2015-06-07',
  baptismDate: '2015-06-07',
  baptismChurch: 'Biserica Harului Localitatea Exemplu',
  transferToChurch: 'Biserica Exemplu Localitatea Exemplu',
  childName: 'Popescu Maria',
  schoolName: 'Școala Gimnazială nr. 1',
  className: 'a III-a',
};

/** What a template may hold: the editor's formatting plus the field and optional-part spans. */
export function sanitizeTemplateHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'ul', 'ol', 'li', 'span'],
    allowedAttributes: { p: ['style'], li: ['style'], span: ['data-field', 'data-optional'] },
    allowedStyles: { '*': { 'text-align': [/^(left|right|center|justify)$/] } },
    // A span means something only as a field or an optional part
    exclusiveFilter: frame => frame.tag === 'span' && !frame.attribs['data-field'] && !frame.attribs['data-optional'],
  }).trim();
}

/**
 * What a certificate may print: the editor's formatting only. The result is rendered by headless
 * Chromium, so nothing that loads or runs may get through.
 */
export function sanitizeCertificateHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'ul', 'ol', 'li'],
    allowedAttributes: { p: ['style'], li: ['style'] },
    allowedStyles: { '*': { 'text-align': [/^(left|right|center|justify)$/] } },
  }).trim();
}

/** True when the HTML holds no text and no field, e.g. an editor that was emptied. */
export function isBlankHtml(html: string): boolean {
  return !/data-field=/.test(html) && sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} }).trim() === '';
}

const isElement = (node: ChildNode): node is Element => node instanceof Element;

/** Puts an element's children in its place. */
function unwrap(node: Element): void {
  const parent = node.parent;
  if (!parent) return;
  parent.children.splice(parent.children.indexOf(node), 1, ...node.children);
  node.children.forEach(child => { child.parent = parent; });
}

/**
 * Fills each field under `nodes` and settles each optional part. Returns true when a required field
 * (one not inside an optional part that was dropped) had no value.
 */
function fill(nodes: ChildNode[], values: Record<string, string>): boolean {
  let missing = false;
  for (const node of [...nodes]) {
    if (!isElement(node)) continue;
    const field = node.attribs['data-field'];
    if (field !== undefined) {
      const value = values[field] ?? '';
      if (!value) missing = true;
      replaceElement(node, new Text(value || MISSING_VALUE));
    } else if (node.attribs['data-optional'] !== undefined) {
      if (fill(node.children, values)) removeElement(node);
      else unwrap(node);
    } else if (fill(node.children, values)) {
      missing = true;
    }
  }
  return missing;
}

/** A template filled for one person, as printable HTML. */
export function renderTemplate(templateHtml: string, values: Record<string, string>): string {
  const document = parseDocument(sanitizeTemplateHtml(templateHtml), { decodeEntities: true });
  fill(document.children, values);
  const isEmpty = (element: Element) => textContent(element).trim() === '';
  findAll(element => ['p', 'li'].includes(element.name) && isEmpty(element), document.children).forEach(removeElement);
  findAll(element => ['ul', 'ol'].includes(element.name) && isEmpty(element), document.children).forEach(removeElement);
  return sanitizeCertificateHtml(render(document.children, { encodeEntities: 'utf8' }));
}
