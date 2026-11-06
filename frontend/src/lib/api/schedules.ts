import { api } from '../api';

export interface Schedule {
  id: number;
  title: string;
  start_date: string;
  end_date: string;
  config: ScheduleConfig;
  status: 'draft' | 'published' | 'archived';
  created_by: number;
  created_at: string;
  updated_at: string;
  created_by_name?: string;
  slots?: ScheduleSlot[];
}

export interface ScheduleSlot {
  id: number;
  schedule_id: number;
  slot_date: string;
  service_label: string;
  role_type_id: number;
  member_id: number | null;
  slot_order: number;
  member_name?: string;
  role_type_name?: string;
}

export interface ScheduleRoleType {
  id: number;
  name: string;
  ministry_role_id: number | null;
  default_count: number;
  sort_order: number;
  ministry_role_name?: string;
}

export interface ScheduleConfig {
  days: { dayOfWeek: number; services: string[] }[];
  roleTypes: { id: number; name: string; countPerService: number }[];
  rules: {
    noSameDay: boolean;
    varyService: boolean;
    maxFrequencyPerMonth: number | null;
  };
  personPool: Record<string, number[]>;
  weights?: Record<string, number>; // memberId → weight (0-200), default from availability
}

export interface MemberUnavailability {
  id: number;
  member_id: number;
  unavailable_date: string;
  service_label: string | null;
  reason: string | null;
  created_by: number | null;
}

export interface CreateScheduleInput {
  title: string;
  start_date: string;
  end_date: string;
  config: ScheduleConfig;
}

export const schedulesApi = {
  list: () => api.get<Schedule[]>('/schedules'),

  getById: (id: number) => api.get<Schedule>(`/schedules/${id}`),

  create: (data: CreateScheduleInput) => api.post<Schedule>('/schedules', data),

  generate: (id: number) => api.post<Schedule>(`/schedules/${id}/generate`, {}),

  updateSlot: (scheduleId: number, slotId: number, memberId: number | null) =>
    api.put(`/schedules/${scheduleId}/slots/${slotId}`, { member_id: memberId }),

  updateStatus: (id: number, status: string) =>
    api.put(`/schedules/${id}/status`, { status }),

  delete: (id: number) => api.delete(`/schedules/${id}`),

  getRoleTypes: () => api.get<ScheduleRoleType[]>('/schedules/role-types'),

  getUnavailabilities: (memberIds: number[], startDate: string, endDate: string) =>
    api.get<MemberUnavailability[]>(
      `/schedules/unavailabilities?memberIds=${memberIds.join(',')}&startDate=${startDate}&endDate=${endDate}`
    ),

  setUnavailability: (memberId: number, date: string, reason?: string, serviceLabel?: string) =>
    api.post('/schedules/unavailabilities', {
      member_id: memberId,
      date,
      reason,
      service_label: serviceLabel,
    }),

  removeUnavailability: (memberId: number, date: string, serviceLabel?: string) => {
    const params = serviceLabel ? `?service_label=${encodeURIComponent(serviceLabel)}` : '';
    return api.delete(`/schedules/unavailabilities/${memberId}/${date}${params}`);
  },

};
