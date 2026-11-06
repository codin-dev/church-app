import { normalizePhoneNumber, getPhoneValidationError } from '@/lib/phoneValidator';
import { DateParts, emptyDate, toIsoDate } from '@/components/public/registration/registrationForm';

export const steps = ['Despre tine', 'Contact', 'Botez', 'Verificare'];
export const stepTitles = [
  'Spune-ne cine ești',
  'Unde locuiești și cum te contactăm?',
  'Pregătirea pentru botez',
  'Verifică înainte de trimitere',
];

export interface BaptismRequestForm {
  lastName: string;
  firstName: string;
  birthDate: DateParts;
  birthPlace: string;
  birthCounty: string;
  phone: string;
  email: string;
  city: string;
  street: string;
  streetNo: string;
  blockNo: string;
  stairway: string;
  floor: string;
  apartmentNo: string;
  preferredDate: DateParts;
  consentAccepted: boolean;
  notes: string;
}

export const initialForm = (): BaptismRequestForm => ({
  lastName: '', firstName: '', birthDate: emptyDate(), birthPlace: '', birthCounty: '',
  phone: '', email: '',
  city: '', street: '', streetNo: '', blockNo: '', stairway: '', floor: '', apartmentNo: '',
  preferredDate: emptyDate(), consentAccepted: false, notes: '',
});

const pad = (value: string) => value.padStart(2, '0');

/** "YYYY-MM-DD" for a real date from today on, else null — the wished baptism date lies ahead. */
export function toUpcomingIsoDate({ day, month, year }: DateParts): string | null {
  if (!day || !month || !/^\d{4}$/.test(year)) return null;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (date.getDate() !== Number(day) || date.getMonth() !== Number(month) - 1) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (date < today || Number(year) > today.getFullYear() + 5) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** The single address line the request keeps, e.g. "Str. Exemplu, nr. 1, bl. A, ap. 5". */
export function addressLine(form: BaptismRequestForm): string {
  return [
    form.street && `Str. ${form.street.trim()}`,
    form.streetNo && `nr. ${form.streetNo.trim()}`,
    form.blockNo && `bl. ${form.blockNo.trim()}`,
    form.stairway && `sc. ${form.stairway.trim()}`,
    form.floor && `et. ${form.floor.trim()}`,
    form.apartmentNo && `ap. ${form.apartmentNo.trim()}`,
  ].filter(Boolean).join(', ');
}

const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
const isBlank = ({ day, month, year }: DateParts) => !day && !month && !year;

/** The first problem that keeps the person on this step, in plain words; null when they can go on. */
export function validateStep(step: number, form: BaptismRequestForm): string | null {
  if (step === 0) {
    if (!form.lastName.trim()) return 'Scrieți numele de familie.';
    if (!form.firstName.trim()) return 'Scrieți prenumele.';
    if (!form.birthDate.day || !form.birthDate.month || !form.birthDate.year) return 'Completați ziua, luna și anul nașterii.';
    if (!toIsoDate(form.birthDate)) return 'Data nașterii nu pare corectă. Verificați ziua, luna și anul.';
    if (!form.birthPlace.trim()) return 'Scrieți localitatea în care v-ați născut.';
    if (!form.birthCounty.trim()) return 'Scrieți județul în care v-ați născut (sau țara, dacă v-ați născut în străinătate).';
  }
  if (step === 1) {
    if (!form.phone.trim()) return 'Scrieți un număr de telefon, ca să vă putem contacta.';
    if (!normalizePhoneNumber(form.phone)) return getPhoneValidationError(form.phone) ?? 'Numărul de telefon nu este corect.';
    if (form.email.trim() && !isEmail(form.email)) return 'Adresa de email nu pare corectă.';
    if (!form.city.trim()) return 'Scrieți localitatea în care locuiți.';
    if (!form.street.trim() && !form.streetNo.trim()) return 'Scrieți strada și numărul casei sau al blocului.';
  }
  if (step === 2 && !isBlank(form.preferredDate) && !toUpcomingIsoDate(form.preferredDate)) {
    return 'Data dorită pentru botez nu pare corectă. Alegeți o zi de azi încolo sau lăsați câmpurile goale.';
  }
  if (step === 3 && !form.consentAccepted) {
    return 'Bifați acordul pentru prelucrarea datelor ca să puteți trimite cererea.';
  }
  return null;
}

/** The body the public baptism request endpoint expects. */
export function toBaptismRequestPayload(form: BaptismRequestForm) {
  return {
    first_name: form.firstName.trim(),
    last_name: form.lastName.trim(),
    birth_date: toIsoDate(form.birthDate) ?? '',
    birth_place: form.birthPlace.trim(),
    birth_county: form.birthCounty.trim(),
    residence_city: form.city.trim(),
    residence_address: addressLine(form),
    phone: normalizePhoneNumber(form.phone) ?? form.phone.trim(),
    email: form.email.trim() || undefined,
    baptism_date: toUpcomingIsoDate(form.preferredDate) ?? undefined,
    notes: form.notes.trim() || undefined,
    gdpr_consent: form.consentAccepted,
  };
}
