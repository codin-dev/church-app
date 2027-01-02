import { api } from '../api';

export interface Singer {
  member_id: number;
  member_name: string;
  lead: boolean;
  backup: boolean;
  organ: boolean;
  service_restriction: string | null;
}

export type TeamPlan = {
  start: string;
  end: string;
  days: { dayOfWeek: number; services: string[] }[];
  lead: number;
  backup: number;
  organ: boolean;
  primaryOrganistId?: number;
  singerIds?: number[];
  exceptions: { id: number; date: string; service: string }[];
};

export type TeamView = {
  people: { id: number; name: string; lead: boolean; backup: boolean; organ: boolean }[];
  teams: {
    date: string;
    service: string;
    unavailable?: number[];
    seats: { role: 'lead' | 'backup' | 'organ' | 'organLead' | 'organBackup'; primary?: number; reason?: string; candidates: number[]; member: number | null }[];
  }[];
};

export interface SingingSchedule {
  id: number;
  title: string;
  start_date: string;
  end_date: string;
  config: { teamPlan?: TeamPlan };
  status: 'draft' | 'published' | 'approved' | 'archived';
  updated_at: string;
  created_by_name?: string;
  teamView: TeamView;
}

export const singingApi = {
  singers: () => api.get<Singer[]>('/singing/singers'),
  saveSinger: (s: Omit<Singer, 'member_name'>) => api.put('/singing/singers', s),
  removeSinger: (id: number) => api.delete('/singing/singers/' + id),
  listSchedules: () => api.get<SingingSchedule[]>('/singing/schedules/list'),
  getSchedule: (id: number) => api.get<SingingSchedule>('/singing/schedules/' + id),
  deleteSchedule: (id: number) => api.delete('/singing/schedules/' + id),
  updateScheduleStatus: (id: number, status: string) => api.put('/singing/schedules/' + id + '/status', { status }),
  preview: (plan: TeamPlan) => api.post<TeamView>('/singing/teams/preview', { plan }),
  regenerate: (draft: SingingSchedule, title: string, plan: TeamPlan, view: TeamView) =>
    api.put<{ id: number }>('/singing/teams/' + draft.id, {
      regenerate: true, version: draft.updated_at, title, plan,
      selections: view.teams.map(t => t.seats.map(s => s.member)),
    }),
  save: (title: string, plan: TeamPlan, view: TeamView, schedule?: SingingSchedule) => {
    const selections = view.teams.map(t => t.seats.map(s => s.member));
    return schedule
      ? api.put<{ id: number }>('/singing/teams/' + schedule.id, { selections, version: schedule.updated_at })
      : api.post<{ id: number }>('/singing/teams', { title, plan, selections });
  },
};
