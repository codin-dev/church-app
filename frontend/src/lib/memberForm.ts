import type { Member } from '../types/index.ts';
import { isValidE164, normalizeRomanianPhone } from './phoneValidator.ts';

/** The groups a member's data is shown and edited in */
export type MemberSection = 'personal' | 'contact' | 'address' | 'church' | 'notes';

/** Everything the add/edit forms hold, as the inputs hold it (strings, dates as YYYY-MM-DD) */
export interface MemberForm {
  first_name: string;
  last_name: string;
  birth_date: string;
  gender: 'M' | 'F' | '';
  marital_status: 'S' | 'M' | 'W' | 'D';
  spouse_name: string;
  spouse_religion: string;
  email: string;
  phone_number: string;
  address_city: string;
  address_street: string;
  address_street_no: string;
  address_block_no: string;
  address_stairway: string;
  address_floor: string;
  address_appartment_no: string;
  member_since: string;
  member_method: 'B' | 'T';
  baptism_date: string;
  baptism_church: string;
  baptised_by: string;
  notes: string;
  is_registered_member: boolean;
}

export const SECTION_FIELDS: Record<MemberSection, (keyof MemberForm)[]> = {
  personal: ['first_name', 'last_name', 'birth_date', 'gender', 'marital_status', 'spouse_name', 'spouse_religion'],
  contact: ['email', 'phone_number'],
  address: [
    'address_city', 'address_street', 'address_street_no', 'address_block_no',
    'address_stairway', 'address_floor', 'address_appartment_no',
  ],
  church: ['member_since', 'member_method', 'baptism_date', 'baptism_church', 'baptised_by'],
  notes: ['notes'],
};

const NUMBER_FIELDS: (keyof MemberForm)[] = ['address_floor', 'address_appartment_no'];
const SPOUSE_FIELDS: (keyof MemberForm)[] = ['spouse_name', 'spouse_religion'];
const MEMBERSHIP_FIELDS: (keyof MemberForm)[] = ['member_since', 'member_method'];

export function emptyMemberForm(isRegistered: boolean): MemberForm {
  return {
    first_name: '', last_name: '', birth_date: '', gender: '', marital_status: 'S',
    spouse_name: '', spouse_religion: '', email: '', phone_number: '',
    address_city: '', address_street: '', address_street_no: '', address_block_no: '',
    address_stairway: '', address_floor: '', address_appartment_no: '',
    member_since: '', member_method: 'B', baptism_date: '', baptism_church: '', baptised_by: '',
    notes: '', is_registered_member: isRegistered,
  };
}

/** The calendar day of an API date ("1990-05-10T00:00:00.000Z" → "1990-05-10"), '' when missing */
function toDateInput(value: string | null | undefined): string {
  if (!value) return '';
  const match = /^\d{4}-\d{2}-\d{2}/.exec(value);
  return match ? match[0] : '';
}

function text(value: string | number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value);
}

export function memberToForm(member: Member): MemberForm {
  return {
    first_name: text(member.first_name),
    last_name: text(member.last_name),
    birth_date: toDateInput(member.birth_date),
    gender: member.gender ?? '',
    marital_status: member.marital_status ?? 'S',
    spouse_name: text(member.spouse_name),
    spouse_religion: text(member.spouse_religion),
    email: text(member.email),
    phone_number: text(member.phone_number),
    address_city: text(member.address_city),
    address_street: text(member.address_street),
    address_street_no: text(member.address_street_no),
    address_block_no: text(member.address_block_no),
    address_stairway: text(member.address_stairway),
    address_floor: text(member.address_floor),
    address_appartment_no: text(member.address_appartment_no),
    member_since: toDateInput(member.member_since),
    member_method: member.member_method ?? 'B',
    baptism_date: toDateInput(member.baptism_date),
    baptism_church: text(member.baptism_church),
    baptised_by: text(member.baptised_by),
    notes: text(member.notes),
    is_registered_member: member.is_registered_member,
  };
}

/** Columns the backend can store as '' to clear them (a DATE or INT column rejects '') */
const DATE_FIELDS: (keyof MemberForm)[] = ['birth_date', 'member_since', 'baptism_date'];

/**
 * The API payload for the given sections only: spouse fields only for married people, membership fields only for
 * registered members. Empty values are left out (the backend keeps what it has), except when editing: a text field
 * that had a value in `original` and was emptied is sent as '' so the backend clears it.
 */
export function formToPayload(form: MemberForm, sections: MemberSection[], original?: MemberForm): Partial<Member> {
  const payload: Record<string, string | number> = {};
  for (const section of sections) {
    for (const field of SECTION_FIELDS[section]) {
      if (SPOUSE_FIELDS.includes(field) && form.marital_status !== 'M') continue;
      if (MEMBERSHIP_FIELDS.includes(field) && !form.is_registered_member) continue;
      if (field === 'member_method' && !form.member_since) continue;
      const value = String(form[field]).trim();
      if (!value) {
        const cleared = original && String(original[field]).trim() !== ''
          && !DATE_FIELDS.includes(field) && !NUMBER_FIELDS.includes(field);
        if (cleared) payload[field] = '';
        continue;
      }
      payload[field] = NUMBER_FIELDS.includes(field) ? Number.parseInt(value, 10) : value;
    }
  }
  return payload as Partial<Member>;
}

/** The form with its phone turned into +40… when that can be done; unchanged otherwise */
export function normalizePhoneInForm(form: MemberForm): MemberForm {
  const phone = form.phone_number.trim();
  if (!phone || isValidE164(phone)) return form;
  const normalized = normalizeRomanianPhone(phone);
  return normalized ? { ...form, phone_number: normalized } : form;
}

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Today's local date as YYYY-MM-DD (the max for date inputs) */
export function todayISO(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The first problem in one section, as a message for the user, or null when it is fine */
export function validateMemberSection(section: MemberSection, form: MemberForm): string | null {
  if (section === 'personal') {
    if (!form.first_name.trim()) return 'Completează prenumele.';
    if (!form.last_name.trim()) return 'Completează numele.';
    if (!form.birth_date) return 'Completează data nașterii.';
    if (form.birth_date > todayISO()) return 'Data nașterii nu poate fi în viitor.';
    if (!form.gender) return 'Alege genul.';
  }
  if (section === 'contact') {
    const email = form.email.trim();
    if (email && !EMAIL_SHAPE.test(email)) return 'Adresa de email nu este validă.';
    const phone = form.phone_number.trim();
    if (phone && !isValidE164(phone) && !normalizeRomanianPhone(phone)) {
      return 'Format invalid. Folosiți formatul: +40XXXXXXXXX';
    }
  }
  return null;
}
