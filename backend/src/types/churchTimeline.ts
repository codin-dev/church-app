import type { EventType, MemberStatus } from './index';

export type TimelineSource = 'membership' | 'event_register';
export type TimelineKind = 'arrival' | 'departure' | 'return' | EventType;
export interface TimelineAccess {
  membership: boolean;
  eventRegister: boolean;
}

export interface TimelineParticipant {
  role: 'member' | 'baptism_names' | 'parents' | 'child' | 'bride' | 'groom' | 'ordained' | 'deceased';
  name: string;
}

export interface TimelineEntry {
  key: string;
  source: TimelineSource;
  kind: TimelineKind;
  date: string | null;
  dateIssue: 'missing' | 'unverified' | null;
  memberId: number | null;
  eventId: number | null;
  participants: TimelineParticipant[];
  departureStatus: Exclude<MemberStatus, 'active'> | null;
  baptismCount: number | null;
  ordinationRole: string | null;
}

export interface TimelineBucket {
  year: number | null;
  source: TimelineSource;
  count: number;
}
