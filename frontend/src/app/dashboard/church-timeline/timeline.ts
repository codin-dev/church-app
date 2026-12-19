import { EVENT_TYPE_LABELS } from '@/components/events/eventDisplay';
import type { EventType } from '@/lib/eventApi';
import type { MemberStatusValue } from '@/lib/memberStatusChange';

export type Source = 'membership' | 'event_register';
export type Kind = 'arrival' | 'departure' | 'return' | EventType;
type ParticipantRole = 'member' | 'baptism_names' | 'parents' | 'child' | 'bride' | 'groom' | 'ordained' | 'deceased';

export interface Entry {
  key: string;
  source: Source;
  kind: Kind;
  date: string | null;
  dateIssue: 'missing' | 'unverified' | null;
  memberId: number | null;
  eventId: number | null;
  participants: { role: ParticipantRole; name: string }[];
  departureStatus: Exclude<MemberStatusValue, 'active'> | null;
  baptismCount: number | null;
  ordinationRole: string | null;
}

interface SourceSummary {
  source: Source;
  firstRecordedYear: number | null;
  lastRecordedYear: number | null;
  undatedCount: number;
}

export interface Years {
  years: { year: number; total: number }[];
  sources: SourceSummary[];
  undatedCount: number;
}

export interface Year {
  year: number;
  entries: Entry[];
  totals: { total: number; byKind: Partial<Record<Kind, number>> };
  coverageState: 'incomplete' | 'unverified';
  coverage: (SourceSummary & { status: 'no_dated_records' | 'outside_recorded_range' | 'unverified' })[];
  undatedCount: number;
}

export interface UndatedPage {
  entries: Entry[];
  total: number;
  page: number;
  pageSize: number;
}

export const sourceLabels: Record<Source, string> = {
  membership: 'Evidența membrilor',
  event_register: 'Registrul de evenimente',
};

export const kindLabels: Record<Kind, string> = {
  arrival: 'Intrări',
  departure: 'Plecări',
  return: 'Reveniri',
  ...EVENT_TYPE_LABELS,
};

export const membershipKinds: Kind[] = ['arrival', 'departure', 'return'];
export const registerKinds = Object.keys(EVENT_TYPE_LABELS) as EventType[];

export const entryLabels: Record<Kind, string> = {
  arrival: 'Intrare',
  departure: 'Plecare',
  return: 'Revenire',
  baptism: 'Botez',
  blessing: 'Binecuvântare',
  wedding: 'Nuntă',
  ordination: 'Ordinare',
  funeral: 'Înmormântare',
};

const monthFormat = new Intl.DateTimeFormat('ro-RO', { month: 'long', timeZone: 'UTC' });
const dateFormat = new Intl.DateTimeFormat('ro-RO', { dateStyle: 'long', timeZone: 'UTC' });

export const months = Array.from({ length: 12 }, (_, index) => monthFormat.format(Date.UTC(2020, index, 1)));
export const formatDate = (date: string) => dateFormat.format(new Date(date));
export const entryMonth = (date: string | null) => date ? Number(date.slice(5, 7)) : 0;

export const recordCount = (total: number) => total === 1 ? '1 înregistrare' : `${total} înregistrări`;
