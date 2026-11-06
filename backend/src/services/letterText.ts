import { CertificateField, DateValue, dayMonthYear, isBlankHtml, monthYear } from './certificateText';

/**
 * Letter templates: the same editor HTML as certificate templates (fields and optional parts, see
 * certificateText.ts), with one field list shared by every letter type. A letter goes to a member or to someone
 * outside the app; member-only fields stay empty for the latter, so templates keep them in optional parts.
 */

/** M and F: the men's and women's text; N: the neutral text, for institutions */
export type LetterVariant = 'M' | 'F' | 'N';

export const LETTER_VARIANTS: LetterVariant[] = ['M', 'F', 'N'];

/** Fields every letter template can use, in the order the editor offers them. */
export const LETTER_FIELDS: CertificateField[] = [
  { key: 'nume', label: 'Numele destinatarului' },
  { key: 'adresa', label: 'Adresa destinatarului' },
  { key: 'data_nasterii', label: 'Data nașterii' },
  { key: 'membru_din', label: 'Membru din (luna și anul)' },
  { key: 'data_botez', label: 'Data botezului' },
  { key: 'biserica', label: 'Numele bisericii noastre' },
  { key: 'adresa_biserica', label: 'Adresa bisericii' },
  { key: 'data', label: 'Data scrisorii' },
];

/** Everything a letter template's fields can be filled from. */
export interface LetterSubject {
  recipientName: string;
  recipientAddress: string;
  birthDate?: DateValue;
  memberSince?: DateValue;
  baptismDate?: DateValue;
  churchName: string;
  churchAddress: string;
  issuedOn: Date;
}

/** Field values (plain text) for one letter; an empty string means the value is missing. */
export function letterValues(subject: LetterSubject): Record<string, string> {
  return {
    nume: subject.recipientName.trim(),
    adresa: subject.recipientAddress.trim(),
    data_nasterii: dayMonthYear(subject.birthDate),
    membru_din: monthYear(subject.memberSince),
    // Free text in the member record: shown as written when it isn't a full date
    data_botez: dayMonthYear(subject.baptismDate) || (typeof subject.baptismDate === 'string' ? subject.baptismDate.trim() : ''),
    biserica: subject.churchName,
    adresa_biserica: subject.churchAddress.trim(),
    data: dayMonthYear(subject.issuedOn, '.'),
  };
}

/** The type's text for a variant; without a neutral text, the neutral variant starts from the men's text. */
export function pickBody(
  type: { body_male: string; body_female: string; body_neutral: string | null },
  variant: LetterVariant
): string {
  if (variant === 'F') return type.body_female;
  if (variant === 'N' && type.body_neutral && !isBlankHtml(type.body_neutral)) return type.body_neutral;
  return type.body_male;
}

export interface MemberAddress {
  address_street: string | null;
  address_street_no: string | null;
  address_block_no: string | null;
  address_stairway: string | null;
  address_floor: number | null;
  address_appartment_no: number | null;
  address_city: string | null;
}

const present = (value: string | number | null): value is string | number =>
  value !== null && String(value).trim() !== '';

/** `Str. Exemplu nr. 3, bl. A, sc. 1, et. 2, ap. 7` and the city on the next line; parts not known are left out. */
export function formatMemberAddress(member: MemberAddress): string {
  const street = [
    present(member.address_street) ? `${String(member.address_street).trim()}${present(member.address_street_no) ? ` nr. ${member.address_street_no}` : ''}` : null,
    present(member.address_block_no) ? `bl. ${member.address_block_no}` : null,
    present(member.address_stairway) ? `sc. ${member.address_stairway}` : null,
    present(member.address_floor) ? `et. ${member.address_floor}` : null,
    present(member.address_appartment_no) ? `ap. ${member.address_appartment_no}` : null,
  ].filter(Boolean).join(', ');
  return [street, member.address_city?.trim() ?? ''].filter(Boolean).join('\n');
}
