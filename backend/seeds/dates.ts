/** Helpers for calendar dates relative to the day of the run. All of them work in local time. */

/** `YYYY-MM-DD`, suitable for DATE columns (avoids time zone conversions). */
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

/** Age in whole years at the date `ref`. */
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

/** Number of days since the epoch, to pass dates through `ctx.ids` (which holds only numbers). */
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

/** The Sunday of day `d`, or the one before it. */
export function sundayOnOrBefore(d: Date): Date {
  return addDays(d, -d.getDay());
}
