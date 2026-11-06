/** Ajutoare pentru date calendaristice relative la ziua rulării. Toate lucrează în ora locală. */

/** `YYYY-MM-DD`, potrivit pentru coloane DATE (evită conversiile de fus orar). */
export function iso(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(d: Date, days: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + days);
  return out;
}

export function addMonths(d: Date, months: number): Date {
  const out = new Date(d);
  out.setMonth(out.getMonth() + months);
  return out;
}

export function addYears(d: Date, years: number): Date {
  const out = new Date(d);
  out.setFullYear(out.getFullYear() + years);
  return out;
}

/** Vârsta în ani întregi la data `ref`. */
export function ageOn(birth: Date, ref: Date): number {
  let age = ref.getFullYear() - birth.getFullYear();
  const beforeBirthday =
    ref.getMonth() < birth.getMonth() ||
    (ref.getMonth() === birth.getMonth() && ref.getDate() < birth.getDate());
  if (beforeBirthday) age -= 1;
  return age;
}

export function minDate(a: Date, b: Date): Date {
  return a.getTime() <= b.getTime() ? a : b;
}

const MS_PER_DAY = 86_400_000;

/** Număr de zile de la epocă, pentru a trece date prin `ctx.ids` (care ține doar numere). */
export function toDayNumber(d: Date): number {
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / MS_PER_DAY);
}

export function fromDayNumber(n: number): Date {
  const u = new Date(n * MS_PER_DAY);
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate());
}

const MONTHS_RO = [
  'Ianuarie', 'Februarie', 'Martie', 'Aprilie', 'Mai', 'Iunie',
  'Iulie', 'August', 'Septembrie', 'Octombrie', 'Noiembrie', 'Decembrie',
];

export function monthNameRo(d: Date): string {
  return MONTHS_RO[d.getMonth()];
}

/** Duminica din ziua `d` sau cea dinaintea ei. */
export function sundayOnOrBefore(d: Date): Date {
  return addDays(d, -d.getDay());
}
