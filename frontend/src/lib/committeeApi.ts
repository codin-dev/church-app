import { api } from './api';

export interface Committee {
  id: number;
  name: string;
  version: number;
  start_date: string;
  end_date: string | null;
  status: 'active' | 'expired' | 'archived';
  election_date: string | null;
  parent_committee_id: number | null;
  notes: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface CommitteeMemberWithDetails {
  id: number;
  committee_id: number;
  member_id: number;
  /** The stable key of the role (see committeeRolesApi); the label is `role_label` */
  role: string;
  role_label: string;
  member_first_name: string;
  member_last_name: string;
  member_email: string | null;
  member_phone: string | null;
  created_at: string;
}

export interface CommitteeWithMembers extends Committee {
  members: CommitteeMemberWithDetails[];
}

export interface CommitteeHistory {
  id: number;
  committee_id: number;
  action_type: string;
  description: string;
  changed_by: number | null;
  changed_by_email?: string;
  created_at: string;
}

export interface CreateCommitteeRequest {
  name?: string;
  start_date: string;
  end_date?: string;
  election_date?: string;
  status?: 'active' | 'expired' | 'archived';
  notes?: string;
}

export interface CreateVersionRequest {
  name?: string;
  start_date: string;
  end_date?: string;
  election_date?: string;
  notes?: string;
}

export interface AddMemberRequest {
  member_id: number;
  role: string;
}

export interface UpdateMemberRoleRequest {
  role: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface CommitteeFilters {
  status?: 'active' | 'expired' | 'archived';
}

export const committeeApi = {
  /**
   * Get all committees with optional filters
   */
  getAll: async (filters?: CommitteeFilters): Promise<ApiResponse<Committee[]>> => {
    const params = new URLSearchParams();
    if (filters?.status) {
      params.append('status', filters.status);
    }
    const queryString = params.toString();
    return api.get(`/committees${queryString ? `?${queryString}` : ''}`);
  },

  /**
   * Get active committee
   */
  getActive: async (): Promise<ApiResponse<CommitteeWithMembers>> => {
    return api.get('/committees/active');
  },

  /**
   * Get committee by ID with members
   */
  getById: async (id: number): Promise<ApiResponse<CommitteeWithMembers>> => {
    return api.get(`/committees/${id}`);
  },

  /**
   * Get committee history
   */
  getHistory: async (id: number): Promise<ApiResponse<CommitteeHistory[]>> => {
    return api.get(`/committees/${id}/history`);
  },

  /**
   * Get committees for a specific member
   */
  getMemberCommittees: async (memberId: number): Promise<ApiResponse<Committee[]>> => {
    return api.get(`/committees/member/${memberId}`);
  },

  /**
   * Create new committee
   */
  create: async (data: CreateCommitteeRequest): Promise<ApiResponse<Committee>> => {
    return api.post('/committees', data);
  },

  /**
   * Update committee
   */
  update: async (id: number, data: Partial<CreateCommitteeRequest>): Promise<ApiResponse<Committee>> => {
    return api.put(`/committees/${id}`, data);
  },

  /**
   * Delete committee
   */
  delete: async (id: number): Promise<ApiResponse<void>> => {
    return api.delete(`/committees/${id}`);
  },

  /**
   * Create new version from existing committee
   */
  createVersion: async (parentId: number, data: CreateVersionRequest): Promise<ApiResponse<Committee>> => {
    return api.post(`/committees/${parentId}/version`, data);
  },

  /**
   * Add member to committee
   */
  addMember: async (committeeId: number, data: AddMemberRequest): Promise<ApiResponse<CommitteeMemberWithDetails>> => {
    return api.post(`/committees/${committeeId}/members`, data);
  },

  /**
   * Update member role
   */
  updateMemberRole: async (committeeId: number, memberId: number, data: UpdateMemberRoleRequest): Promise<ApiResponse<CommitteeMemberWithDetails>> => {
    return api.put(`/committees/${committeeId}/members/${memberId}`, data);
  },

  /**
   * Remove member from committee
   */
  removeMember: async (committeeId: number, memberId: number): Promise<ApiResponse<void>> => {
    return api.delete(`/committees/${committeeId}/members/${memberId}`);
  },
};
