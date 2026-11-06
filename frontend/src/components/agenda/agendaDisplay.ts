import {
  BookOpen, Church, Droplet, Flower2, HandHeart, Heart, House, Users, type LucideIcon,
} from 'lucide-react';
import type { AgendaCategory, AgendaEvent } from '@/lib/api/agenda';

export interface CategoryDisplay {
  label: string;
  icon: LucideIcon;
  /** Icon tile colours */
  tile: string;
}

export const CATEGORIES: Record<AgendaCategory, CategoryDisplay> = {
  wedding: { label: 'Nuntă', icon: Heart, tile: 'bg-rose-50 text-rose-700' },
  funeral: { label: 'Înmormântare', icon: Flower2, tile: 'bg-slate-100 text-slate-700' },
  baptism: { label: 'Botez', icon: Droplet, tile: 'bg-sky-50 text-sky-700' },
  blessing: { label: 'Binecuvântare', icon: HandHeart, tile: 'bg-amber-50 text-amber-800' },
  visit: { label: 'Vizită', icon: House, tile: 'bg-emerald-50 text-emerald-700' },
  meeting: { label: 'Ședință', icon: Users, tile: 'bg-violet-50 text-violet-700' },
  service: { label: 'Serviciu', icon: Church, tile: 'bg-brand-50 text-brand-ink' },
  other: { label: 'Altceva', icon: BookOpen, tile: 'bg-slate-100 text-slate-700' },
};

export const CATEGORY_ORDER: AgendaCategory[] = ['wedding', 'funeral', 'baptism', 'blessing', 'visit', 'meeting', 'service', 'other'];

const WEEKDAYS_SHORT = ['Dum', 'Lun', 'Mar', 'Mie', 'Joi', 'Vin', 'Sâm'];
const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie',
  'octombrie', 'noiembrie', 'decembrie'];

export function toIso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function fromIso(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function addDays(iso: string, days: number): string {
  const date = fromIso(iso);
  date.setDate(date.getDate() + days);
  return toIso(date);
}

export function todayIso(): string {
  return toIso(new Date());
}

export function weekdayShort(iso: string): string {
  return WEEKDAYS_SHORT[fromIso(iso).getDay()];
}

export function monthTitle(year: number, month: number): string {
  const name = MONTHS[month];
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`;
}

/** "sâmbătă, 14 noiembrie" — the year only when it is not this one */
export function longDay(iso: string): string {
  const date = fromIso(iso);
  const weekday = date.toLocaleDateString('ro-RO', { weekday: 'long' });
  const year = date.getFullYear() === new Date().getFullYear() ? '' : ` ${date.getFullYear()}`;
  return `${weekday}, ${date.getDate()} ${MONTHS[date.getMonth()]}${year}`;
}

export function timeText(event: Pick<AgendaEvent, 'startTime' | 'endTime'>): string {
  if (!event.startTime) return 'Toată ziua';
  return event.endTime ? `${event.startTime} – ${event.endTime}` : event.startTime;
}

/** Days until the coming Sunday, 0 on a Sunday */
function daysToSunday(iso: string): number {
  return (7 - fromIso(iso).getDay()) % 7;
}

/** The heading an upcoming day falls under: Azi, Mâine, this week, next week, then by month. */
export function groupLabel(iso: string, today: string): string {
  if (iso < today) return 'Trecute';
  if (iso === today) return 'Azi';
  if (iso === addDays(today, 1)) return 'Mâine';
  const endOfWeek = addDays(today, daysToSunday(today));
  if (iso <= endOfWeek) return 'Săptămâna aceasta';
  if (iso <= addDays(endOfWeek, 7)) return 'Săptămâna viitoare';
  const date = fromIso(iso);
  return monthTitle(date.getFullYear(), date.getMonth());
}

export interface QuickDay {
  label: string;
  iso: string;
}

/** One-tap days for the add sheet: today, tomorrow and the coming weekend, without repeats. */
export function quickDays(today: string): QuickDay[] {
  const days: QuickDay[] = [{ label: 'Azi', iso: today }, { label: 'Mâine', iso: addDays(today, 1) }];
  // On a Sunday the coming weekend is next week's
  const sunday = addDays(today, daysToSunday(today) || 7);
  const saturday = addDays(sunday, -1);
  for (const day of [{ label: 'Sâmbătă', iso: saturday }, { label: 'Duminică', iso: sunday }]) {
    if (day.iso > addDays(today, 1)) days.push(day);
  }
  return days;
}

const CATEGORY_WORDS: [AgendaCategory, RegExp][] = [
  ['wedding', /nunt|cununi/],
  ['funeral', /[iî]nmorm[aâ]nt|priveghi|deces/],
  ['baptism', /botez/],
  ['blessing', /binecuv[aâ]nt/],
  ['visit', /vizit/],
  ['meeting', /[sș]edin[tț]|consiliu|comitet|[iî]nt[aâ]lnire|consiliere/],
  ['service', /serviciu|slujb|repeti[tț]i|conferin[tț]/],
];

/** Guesses the kind of event from its title, so nobody has to pick it. */
export function guessCategory(title: string): AgendaCategory | null {
  const text = title.toLowerCase();
  return CATEGORY_WORDS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}
