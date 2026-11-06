import { api } from '../api';
import { API_BASE } from '../apiBase';

export type AgendaCategory = 'wedding' | 'funeral' | 'baptism' | 'blessing' | 'visit' | 'meeting' | 'service' | 'other';

export interface AgendaEvent {
  id: number;
  title: string;
  category: AgendaCategory;
  eventDate: string;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
  notes: string | null;
  responsibleUserId: number | null;
  responsibleName: string | null;
  createdBy: number | null;
  createdByName: string | null;
}

export type AgendaEventInput = Omit<AgendaEvent, 'id' | 'responsibleName' | 'createdBy' | 'createdByName'>;

export interface AgendaPerson {
  user_id: number;
  name: string;
}

export const agendaApi = {
  list: (from: string, to: string) => api.get<AgendaEvent[]>(`/agenda?from=${from}&to=${to}`),
  people: () => api.get<AgendaPerson[]>('/agenda/people'),
  create: (input: AgendaEventInput) => api.post<AgendaEvent>('/agenda', input),
  update: (id: number, input: AgendaEventInput) => api.put<AgendaEvent>(`/agenda/${id}`, input),
  remove: (id: number) => api.delete<void>(`/agenda/${id}`),
  feedToken: (renew = false) => api.post<{ token: string }>('/agenda/feed-token', { renew }),
};

/** The address a phone calendar subscribes to; the API address may be relative to the site. */
export function agendaFeedUrl(token: string): string {
  const base = API_BASE;
  const absolute = /^https?:\/\//.test(base) ? base : `${window.location.origin}${base}`;
  return `${absolute}/agenda/feed/${token}.ics`;
}
