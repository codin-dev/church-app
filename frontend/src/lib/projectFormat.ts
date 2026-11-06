/** Formatting helpers for the "Proiecte" module (Romanian copy, lei only). */

const MONTHS_SHORT = ['Ian', 'Feb', 'Mar', 'Apr', 'Mai', 'Iun', 'Iul', 'Aug', 'Sep', 'Oct', 'Noi', 'Dec'];
const MONTHS_LONG = [
  'ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie',
  'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie',
];

/** 38450 → '38.450', 500.5 → '500,5'. */
export function formatAmount(n: number): string {
  return n.toLocaleString('ro-RO', { maximumFractionDigits: 2 });
}

/** 38450 → '38.450 lei', 500.5 → '500,5 lei'. */
export function formatLei(n: number): string {
  return `${formatAmount(n)} lei`;
}

// Romanian IBAN, written compact or in groups of four separated by single spaces.
const IBAN_PATTERN = /\bRO\d{2} ?[A-Z]{4}(?: ?[A-Z0-9]{4}){4}\b/;

/** The first Romanian IBAN in the free text exactly as written (spaces kept), if any. */
export function findIbanAsWritten(text: string): string | null {
  return IBAN_PATTERN.exec(text)?.[0] ?? null;
}

/** Finds the first Romanian IBAN in the free text, if any, returned without spaces. */
export function findIban(text: string): string | null {
  return findIbanAsWritten(text)?.replace(/\s/g, '') ?? null;
}

const bucharestDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit',
});

/** Today in the church's time zone (Europe/Bucharest) as YYYY-MM-DD, whatever the browser's zone. */
export function todayInBucharest(now: Date = new Date()): string {
  const parts = Object.fromEntries(bucharestDay.formatToParts(now).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** The current month in Europe/Bucharest as YYYY-MM. */
export function currentMonthInBucharest(now: Date = new Date()): string {
  return todayInBucharest(now).slice(0, 7);
}

const dateTimeFormat = new Intl.DateTimeFormat('ro-RO', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Europe/Bucharest',
});

/** '2026-10-12' → '12.10.2026'; ISO timestamps are shown in the church's time zone. */
export function formatRoDate(value: string): string {
  const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (plain) return `${plain[3]}.${plain[2]}.${plain[1]}`;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateTimeFormat.format(date);
}

function monthIndex(month: string): number {
  return Number(month.slice(5, 7)) - 1;
}

/** '2026-10' → 'Oct'. */
export function formatMonthRo(month: string): string {
  return MONTHS_SHORT[monthIndex(month)] ?? month;
}

/** '2026-10' → 'octombrie' (for screen-reader labels). */
export function formatMonthLongRo(month: string): string {
  return MONTHS_LONG[monthIndex(month)] ?? month;
}

/** 42 → '42 de contribuții', 1 → '1 contribuție', 5 → '5 contribuții' (Romanian plural with „de” from 20). */
export function formatCount(n: number, one: string, few: string): string {
  if (n === 1) return `1 ${one}`;
  const rest = n % 100;
  const needsDe = n >= 20 && (rest === 0 || rest >= 20);
  return `${n.toLocaleString('ro-RO')} ${needsDe ? 'de ' : ''}${few}`;
}

/**
 * Parses an amount typed by a person: „85.000”, „85000”, „85 000”, „1.234,56”, „12,5”.
 * Returns null for an empty field and NaN for text that is not an amount.
 */
export function parseAmountInput(raw: string): number | null {
  const s = raw.replace(/\s/g, '').replace(/lei$/i, '');
  if (!s) return null;
  let normalized = s;
  if (s.includes(',')) normalized = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) normalized = s.replace(/\./g, '');
  return /^\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : NaN;
}
