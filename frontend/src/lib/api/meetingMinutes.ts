import { api as apiClient } from '../api';
import { API_BASE } from '../apiBase';

export interface MeetingMinute {
  id: number;
  meeting_number: string;
  meeting_date: string;
  location: string | null;
  meeting_type: 'committee' | 'general_assembly' | 'other';
  custom_meeting_type: string | null;
  is_regular: boolean;
  presided_by_member_id: number | null;
  secretary_member_id: number | null;
  open_issues: string | null;
  status: 'draft' | 'approved';
  committee_id: number | null;
  created_by: number | null;
  approved_by: number | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MeetingParticipant {
  id: number;
  meeting_id: number;
  member_id: number;
  present: boolean;
  created_at: string;
}

export interface MeetingTopic {
  id: number;
  meeting_id: number;
  topic_order: number;
  subject: string;
  content: string;
  responsible_member_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface CreateMeetingMinuteData {
  meeting_date: string;
  location?: string;
  meeting_type: 'committee' | 'general_assembly' | 'other';
  custom_meeting_type?: string;
  is_regular?: boolean;
  presided_by_member_id?: number;
  secretary_member_id?: number;
  open_issues?: string;
  committee_id?: number;
}

export interface UpdateMeetingMinuteData {
  meeting_number?: string;
  meeting_date?: string;
  location?: string;
  meeting_type?: 'committee' | 'general_assembly' | 'other';
  custom_meeting_type?: string;
  is_regular?: boolean;
  presided_by_member_id?: number;
  secretary_member_id?: number;
  open_issues?: string;
  committee_id?: number;
}

export interface CreateTopicData {
  topic_order: number;
  subject: string;
  content: string;
  responsible_member_id?: number;
}

export const meetingMinutesApi = {
  // Meeting Minutes CRUD
  getNextNumber: async (): Promise<{ nextNumber: string }> => {
    const response = await apiClient.get<{ nextNumber: string }>('/meeting-minutes/next-number');
    return response.data as { nextNumber: string };
  },

  getAll: async (filters?: {
    status?: 'draft' | 'approved';
    meeting_type?: string;
    committee_id?: number;
    from_date?: string;
    to_date?: string;
  }): Promise<MeetingMinute[]> => {
    const params = new URLSearchParams();
    if (filters?.status) params.append('status', filters.status);
    if (filters?.meeting_type) params.append('meeting_type', filters.meeting_type);
    if (filters?.committee_id) params.append('committee_id', filters.committee_id.toString());
    if (filters?.from_date) params.append('from_date', filters.from_date);
    if (filters?.to_date) params.append('to_date', filters.to_date);

    const response = await apiClient.get<MeetingMinute[]>(`/meeting-minutes?${params.toString()}`);
    return response.data as MeetingMinute[];
  },

  getById: async (id: number): Promise<MeetingMinute> => {
    const response = await apiClient.get<MeetingMinute>(`/meeting-minutes/${id}`);
    return response.data as MeetingMinute;
  },

  getByNumber: async (meetingNumber: string): Promise<MeetingMinute> => {
    const response = await apiClient.get<MeetingMinute>(`/meeting-minutes/number/${meetingNumber}`);
    return response.data as MeetingMinute;
  },

  create: async (data: CreateMeetingMinuteData): Promise<MeetingMinute> => {
    const response = await apiClient.post<MeetingMinute>('/meeting-minutes', data);
    return response.data as MeetingMinute;
  },

  update: async (id: number, data: UpdateMeetingMinuteData): Promise<MeetingMinute> => {
    const response = await apiClient.put<MeetingMinute>(`/meeting-minutes/${id}`, data);
    return response.data as MeetingMinute;
  },

  approve: async (id: number): Promise<MeetingMinute> => {
    const response = await apiClient.post<MeetingMinute>(`/meeting-minutes/${id}/approve`, {});
    return response.data as MeetingMinute;
  },

  delete: async (id: number): Promise<void> => {
    await apiClient.delete(`/meeting-minutes/${id}`);
  },

  // Participants
  getParticipants: async (meetingId: number): Promise<MeetingParticipant[]> => {
    const response = await apiClient.get<MeetingParticipant[]>(`/meeting-minutes/${meetingId}/participants`);
    return response.data as MeetingParticipant[];
  },

  addParticipant: async (
    meetingId: number,
    data: { member_id: number; present?: boolean }
  ): Promise<MeetingParticipant> => {
    const response = await apiClient.post<MeetingParticipant>(`/meeting-minutes/${meetingId}/participants`, data);
    return response.data as MeetingParticipant;
  },

  removeParticipant: async (meetingId: number, memberId: number): Promise<void> => {
    await apiClient.delete(`/meeting-minutes/${meetingId}/participants/${memberId}`);
  },

  clearParticipants: async (meetingId: number): Promise<void> => {
    await apiClient.delete(`/meeting-minutes/${meetingId}/participants`);
  },

  // Topics
  getTopics: async (meetingId: number): Promise<MeetingTopic[]> => {
    const response = await apiClient.get<MeetingTopic[]>(`/meeting-minutes/${meetingId}/topics`);
    return response.data as MeetingTopic[];
  },

  createTopic: async (meetingId: number, data: CreateTopicData): Promise<MeetingTopic> => {
    const response = await apiClient.post<MeetingTopic>(`/meeting-minutes/${meetingId}/topics`, data);
    return response.data as MeetingTopic;
  },

  updateTopic: async (
    meetingId: number,
    topicId: number,
    data: Partial<CreateTopicData>
  ): Promise<MeetingTopic> => {
    const response = await apiClient.put<MeetingTopic>(`/meeting-minutes/${meetingId}/topics/${topicId}`, data);
    return response.data as MeetingTopic;
  },

  deleteTopic: async (meetingId: number, topicId: number): Promise<void> => {
    await apiClient.delete(`/meeting-minutes/${meetingId}/topics/${topicId}`);
  },

  clearTopics: async (meetingId: number): Promise<void> => {
    await apiClient.delete(`/meeting-minutes/${meetingId}/topics`);
  },

  // PDF Download
  downloadPDF: async (meetingId: number, filename: string): Promise<void> => {
    const response = await fetch(`${API_BASE}/meeting-minutes/${meetingId}/download-pdf`, {
      headers: {
        Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
      },
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.message || 'Failed to download PDF');
    }

    // Create blob from response
    const blob = await response.blob();

    // Create temporary download link
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();

    // Cleanup
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  },
};
