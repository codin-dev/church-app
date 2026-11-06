import { normalizePhoneNumber, getPhoneValidationError } from '@/lib/phoneValidator';
import { agreementProblem, commitmentsToSend, type AgreementContext } from './agreement';

export const inputClass =
  'w-full min-h-12 rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-focus focus:ring-4 focus:ring-brand-100';
export const labelClass = 'mb-2 block font-semibold text-slate-800';
export const hintClass = 'mt-2 text-sm text-slate-500';

export const steps = ['Despre tine', 'Contact', 'Familie', 'Botez', 'Acord', 'Verificare'];
export const stepTitles = [
  'Spune-ne cine ești',
  'Cum te putem contacta?',
  'Familia ta',
  'Despre botezul tău',
  'Angajament și acord',
  'Verifică înainte de trimitere',
];

/** Rows of the children table; the server allows the same number. */
export const maxChildren = 15;

/** A date typed as three separate boxes (zi / lună / an), like on the paper form. */
export interface DateParts {
  day: string;
  month: string;
  year: string;
}

export const emptyDate = (): DateParts => ({ day: '', month: '', year: '' });

export interface ChildRow {
  key: number;
  firstName: string;
  lastName: string;
  birthDate: DateParts;
  gender: 'M' | 'F' | '';
}

export type MaritalStatus = 'S' | 'M' | 'W' | 'D';

export interface RegistrationForm {
  lastName: string;
  firstName: string;
  birthDate: DateParts;
  gender: 'M' | 'F' | '';
  phone: string;
  email: string;
  city: string;
  street: string;
  streetNo: string;
  blockNo: string;
  stairway: string;
  floor: string;
  apartmentNo: string;
  maritalStatus: MaritalStatus | '';
  spouseName: string;
  spouseReligion: string;
  children: ChildRow[];
  baptismDate: DateParts;
  baptisedBy: string;
  baptismChurch: string;
  commitmentsAccepted: boolean;
  /** The commitments that were on screen when the box was ticked */
  commitmentsSeen: string[];
  consentAccepted: boolean;
  notes: string;
}

export const initialForm = (): RegistrationForm => ({
  lastName: '', firstName: '', birthDate: emptyDate(), gender: '',
  phone: '', email: '',
  city: '', street: '', streetNo: '', blockNo: '', stairway: '', floor: '', apartmentNo: '',
  maritalStatus: '', spouseName: '', spouseReligion: '', children: [],
  baptismDate: emptyDate(), baptisedBy: '', baptismChurch: '',
  commitmentsAccepted: false, commitmentsSeen: [], consentAccepted: false, notes: '',
});

export const maritalStatusLabels: Record<MaritalStatus, string> = {
  S: 'Necăsătorit(ă)',
  M: 'Căsătorit(ă)',
  W: 'Văduv(ă)',
  D: 'Divorțat(ă)',
};

export const monthNames = [
  'ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie',
  'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie',
];

const pad = (value: string) => value.padStart(2, '0');

/** "YYYY-MM-DD" when all three parts form a real date that is not in the future, else null. */
export function toIsoDate({ day, month, year }: DateParts): string | null {
  if (!day || !month || !/^\d{4}$/.test(year)) return null;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (date.getDate() !== Number(day) || date.getMonth() !== Number(month) - 1) return null;
  if (date > new Date() || Number(year) < 1900) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Baptism dates are free text on the record: a full date, "luna anul", or just the year. */
export function toBaptismText(parts: DateParts): string {
  if (!parts.year) return '';
  if (parts.day && parts.month) return `${pad(parts.day)}.${pad(parts.month)}.${parts.year}`;
  if (parts.month) return `${monthNames[Number(parts.month) - 1]} ${parts.year}`;
  return parts.year;
}

export function formatDateParts(parts: DateParts): string {
  if (!parts.year) return '';
  return [parts.day, parts.month ? monthNames[Number(parts.month) - 1] : '', parts.year].filter(Boolean).join(' ');
}

const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

/** The first problem that keeps the person on this step, in plain words; null when they can go on. */
export function validateStep(step: number, form: RegistrationForm, agreement: AgreementContext): string | null {
  if (step === 0) {
    if (!form.lastName.trim()) return 'Scrieți numele de familie.';
    if (!form.firstName.trim()) return 'Scrieți prenumele.';
    if (!form.birthDate.day || !form.birthDate.month || !form.birthDate.year) return 'Completați ziua, luna și anul nașterii.';
    if (!toIsoDate(form.birthDate)) return 'Data nașterii nu pare corectă. Verificați ziua, luna și anul.';
    if (!form.gender) return 'Alegeți dacă sunteți bărbat sau femeie.';
  }
  if (step === 1) {
    if (!form.phone.trim() && !form.email.trim()) return 'Lăsați-ne măcar un număr de telefon sau o adresă de email, ca să vă putem contacta.';
    if (form.phone.trim() && !normalizePhoneNumber(form.phone)) return getPhoneValidationError(form.phone) ?? 'Numărul de telefon nu este corect.';
    if (form.email.trim() && !isEmail(form.email)) return 'Adresa de email nu pare corectă.';
  }
  if (step === 2) {
    if (!form.maritalStatus) return 'Alegeți starea civilă.';
    for (const [index, child] of form.children.entries()) {
      const label = child.firstName.trim() || `copilul ${index + 1}`;
      if (!child.firstName.trim() || !child.lastName.trim()) return `Completați numele și prenumele pentru ${label}.`;
      if (!toIsoDate(child.birthDate)) return `Data nașterii lipsește sau nu este corectă pentru ${label}.`;
      if (!child.gender) return `Alegeți dacă ${label} este băiat sau fată.`;
    }
  }
  if (step === 3 && form.baptismDate.year && !/^\d{4}$/.test(form.baptismDate.year)) {
    return 'Anul botezului trebuie să aibă 4 cifre (de exemplu 2015).';
  }
  if (step === 4) return agreementProblem(form, agreement);
  return null;
}

/** The body the public registration endpoint expects. */
/** `commitments` is the list on screen now; the list sent is the ticked one; the server refuses it when the church's list has changed since. */
export function toRegistrationPayload(form: RegistrationForm, commitments: string[]) {
  const married = form.maritalStatus === 'M';
  return {
    first_name: form.firstName.trim(),
    last_name: form.lastName.trim(),
    birth_date: toIsoDate(form.birthDate) ?? '',
    gender: form.gender as 'M' | 'F',
    marital_status: form.maritalStatus || 'S',
    email: form.email.trim() || undefined,
    phone_number: form.phone.trim() ? normalizePhoneNumber(form.phone) ?? undefined : undefined,
    address_city: form.city,
    address_street: form.street,
    address_street_no: form.streetNo,
    address_block_no: form.blockNo,
    address_stairway: form.stairway,
    address_floor: form.floor,
    address_appartment_no: form.apartmentNo,
    spouse_name: married ? form.spouseName : '',
    spouse_religion: married ? form.spouseReligion : '',
    children: form.children.map(child => ({
      first_name: child.firstName.trim(),
      last_name: child.lastName.trim(),
      birth_date: toIsoDate(child.birthDate) ?? '',
      gender: child.gender as 'M' | 'F',
    })),
    baptism_date: toBaptismText(form.baptismDate),
    baptised_by: form.baptisedBy,
    baptism_church: form.baptismChurch,
    commitments_accepted: form.commitmentsAccepted,
    commitments_shown: commitmentsToSend(form, commitments),
    consent_accepted: form.consentAccepted,
    notes: form.notes,
  };
}
