import { api } from '../api';

export interface SingingGroupMember {
  id: number;
  singing_group_id: number;
  member_id: number;
  voice_type: 'lead' | 'backup';
  is_floating: boolean;
  service_restriction: string | null;
  member_name: string;
  gender: string;
}

export interface SingingGroup {
  id: number;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
  members: SingingGroupMember[];
}

export interface SingingGroupScheduleConfig {
  days: { dayOfWeek: number; services: string[] }[];
  rules: { varyService: boolean };
  selectedGroupIds?: number[];
}

export interface SingingGroupSlot {
  id: number;
  schedule_id: number;
  slot_date: string;
  service_label: string;
  singing_group_id: number;
  slot_order: number;
  group_name: string;
}

export interface SingingGroupSlotOverride {
  id: number;
  slot_id: number;
  original_member_id: number;
  replacement_member_id: number | null;
  reason: string;
  original_member_name: string;
  replacement_member_name: string | null;
  original_voice_type: string;
}

export interface SingingGroupSlotExtra {
  id: number;
  slot_id: number;
  member_id: number;
  member_name: string;
  reason: string | null;
}

export interface SingingGroupSchedule {
  id: number;
  title: string;
  start_date: string;
  end_date: string;
  config: SingingGroupScheduleConfig;
  status: 'draft' | 'approved' | 'archived';
  created_by: number;
  created_at: string;
  updated_at: string;
  created_by_name?: string;
  slots?: SingingGroupSlot[];
  overrides?: SingingGroupSlotOverride[];
  extras?: SingingGroupSlotExtra[];
}

export interface GeneratedSlot {
  slotDate: string;
  serviceLabel: string;
  groupId: number;
  slotOrder: number;
}

export interface GeneratedOverride {
  slotDate: string;
  serviceLabel: string;
  groupId: number;
  originalMemberId: number;
  replacementMemberId: number | null;
  replacementName: string | null;
  reason: string;
}

export interface GenerationResult {
  slots: GeneratedSlot[];
  overrides: GeneratedOverride[];
  warnings: string[];
}

const BASE = '/singing-groups';

export const singingGroupsApi = {
  // Groups
  listGroups: () => api.get<SingingGroup[]>(BASE),

  getGroup: (id: number) => api.get<SingingGroup>(`${BASE}/${id}`),

  createGroup: (data: { name: string; description?: string }) =>
    api.post<SingingGroup>(BASE, data),

  updateGroup: (id: number, data: { name: string; description?: string }) =>
    api.put<SingingGroup>(`${BASE}/${id}`, data),

  deleteGroup: (id: number) => api.delete(`${BASE}/${id}`),

  // Members
  addMember: (groupId: number, data: { member_id: number; voice_type: string; is_floating: boolean; service_restriction: string | null }) =>
    api.post<SingingGroupMember>(`${BASE}/${groupId}/members`, data),

  updateMember: (groupId: number, memberId: number, data: { voice_type: string; is_floating: boolean; service_restriction: string | null }) =>
    api.put<SingingGroupMember>(`${BASE}/${groupId}/members/${memberId}`, data),

  removeMember: (groupId: number, memberId: number) =>
    api.delete(`${BASE}/${groupId}/members/${memberId}`),

  // Schedules
  listSchedules: () => api.get<SingingGroupSchedule[]>(`${BASE}/schedules/list`),

  getSchedule: (id: number) => api.get<SingingGroupSchedule>(`${BASE}/schedules/${id}`),

  createSchedule: (data: { title: string; start_date: string; end_date: string; config: SingingGroupScheduleConfig }) =>
    api.post<SingingGroupSchedule>(`${BASE}/schedules`, data),

  deleteSchedule: (id: number) => api.delete(`${BASE}/schedules/${id}`),

  updateScheduleStatus: (id: number, status: string) =>
    api.put(`${BASE}/schedules/${id}/status`, { status }),

  generateSlots: (id: number) =>
    api.post<GenerationResult>(`${BASE}/schedules/${id}/generate`, {}),

  updateSlotGroup: (scheduleId: number, slotId: number, singingGroupId: number) =>
    api.put(`${BASE}/schedules/${scheduleId}/slots/${slotId}`, { singing_group_id: singingGroupId }),

  createOverride: (scheduleId: number, data: {
    slot_id: number;
    original_member_id: number;
    replacement_member_id: number | null;
  }) => api.post(`${BASE}/schedules/${scheduleId}/overrides`, data),

  deleteOverride: (scheduleId: number, overrideId: number) =>
    api.delete(`${BASE}/schedules/${scheduleId}/overrides/${overrideId}`),

  addSlotExtra: (scheduleId: number, data: { slot_id: number; member_id: number }) =>
    api.post(`${BASE}/schedules/${scheduleId}/extras`, data),

  deleteSlotExtra: (scheduleId: number, extraId: number) =>
    api.delete(`${BASE}/schedules/${scheduleId}/extras/${extraId}`),
};
