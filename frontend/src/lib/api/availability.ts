import { api } from '../api';

export type ScheduleKind = 'singing' | 'preaching';
export const kindLabel = { singing: 'Cântări', preaching: 'Predică și îndemn' };
export type Absence = { id: number; start: string; end: string };
export type Availability = { enabled: boolean; kinds: ScheduleKind[]; absences: Absence[] };
export type AddResult = { absences: Absence[]; hasConflicts: boolean; withoutCoordinator: ScheduleKind[] };
export type Coordinator = { id: number | null; candidates: { id: number; name: string }[] };
const personal = '/profile/me/availability';
const manager = (kind: ScheduleKind) => (kind === 'singing' ? '/singing' : '/schedules') + '/coordinator';

export const availabilityApi = {
  list: () => api.get<Availability>(personal),
  add: (start: string, end: string) => api.post<AddResult>(personal, {start,end}),
  remove: (id: number) => api.delete(personal + '/' + id),
  coordinator: (kind: ScheduleKind) => api.get<Coordinator>(manager(kind)),
  setCoordinator: (kind: ScheduleKind, id: number | null) => api.put<Coordinator>(manager(kind), {id}),
};
