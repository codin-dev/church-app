import { api } from './api';
import { Member, ApiResponse } from '@/types';
import { API_BASE } from './apiBase';
import type { MemberStatusFilter } from './memberListFilters';
import type { MemberStatusValue, statusPayload } from './memberStatusChange';

export interface MemberStatusImpact {
  accounts: { email: string; effect: 'blocked' | 'kept' | 'reactivated' | 'none' }[];
  family: {
    id: number;
    full_name: string;
    relationship_type: 'head' | 'spouse' | 'child';
    is_registered_member: boolean;
    suggested: boolean;
  }[];
}

export interface MemberStatusHistoryEntry {
  id: number;
  status: MemberStatusValue;
  effective_date: string;
  reason: string | null;
  transfer_to_church: string | null;
  notes: string | null;
  created_at: string;
  changed_by_name: string | null;
}

export const memberApi = {
  getAll: async (params?: {
    page?: number;
    limit?: number;
    search?: string;
    gender?: 'M' | 'F';
    isRegistered?: boolean;
    minAge?: number;
    maxAge?: number;
    memberStatus?: MemberStatusFilter;
    sortBy?: string;
    sortOrder?: 'ASC' | 'DESC';
    includeRoles?: boolean;
    /** Members having any of these tags */
    tags?: number[];
  }): Promise<ApiResponse<{ members: Member[]; pagination: { total: number; page: number; totalPages: number; limit: number } }>> => {
    const queryParams = new URLSearchParams();
    if (params?.page) queryParams.append('page', params.page.toString());
    if (params?.limit) queryParams.append('limit', params.limit.toString());
    if (params?.search) queryParams.append('search', params.search);
    if (params?.gender) queryParams.append('gender', params.gender);
    if (params?.isRegistered !== undefined) queryParams.append('isRegistered', params.isRegistered.toString());
    if (params?.minAge !== undefined) queryParams.append('minAge', params.minAge.toString());
    if (params?.maxAge !== undefined) queryParams.append('maxAge', params.maxAge.toString());
    if (params?.memberStatus) queryParams.append('memberStatus', params.memberStatus);
    if (params?.sortBy) queryParams.append('sortBy', params.sortBy);
    if (params?.sortOrder) queryParams.append('sortOrder', params.sortOrder);
    if (params?.includeRoles) queryParams.append('includeRoles', 'true');
    if (params?.tags && params.tags.length > 0) queryParams.append('tags', params.tags.join(','));

    return api.post('/members/search', Object.fromEntries(queryParams));
  },

  getById: async (id: number): Promise<ApiResponse<Member>> => {
    return api.get(`/members/${id}`);
  },

  create: async (data: Partial<Member>): Promise<ApiResponse<Member>> => {
    return api.post('/members', data);
  },

  update: async (id: number, data: Partial<Member>): Promise<ApiResponse<Member>> => {
    return api.put(`/members/${id}`, data);
  },

  delete: async (id: number): Promise<ApiResponse<void>> => {
    return api.delete(`/members/${id}`);
  },

  createAccount: async (id: number): Promise<ApiResponse<{ email: string; temporaryPassword: string; roleNote: string | null }>> => {
    return api.post(`/members/${id}/create-account`, {});
  },

  promoteMember: async (
    id: number,
    data: {
      memberSince?: string;
      memberMethod?: 'B' | 'T';
      baptismDate?: string;
    }
  ): Promise<ApiResponse<Member>> => {
    return api.put(`/members/${id}/promote`, data);
  },

  getProfile: async (): Promise<ApiResponse<{ id: number; fullName: string }>> => {
    return api.get('/profile/me');
  },

  getCertificateChildNames: async (memberId: number): Promise<ApiResponse<{ childNames: string[]; childGenders?: Record<string, 'M' | 'F'> }>> => {
    return api.get(`/profile/me/children/${memberId}`);
  },

  updateMemberStatus: async (id: number, data: ReturnType<typeof statusPayload>): Promise<ApiResponse<Member>> => {
    return api.post(`/members/${id}/status`, data);
  },

  /** What a change to `status` would do to the member's accounts and family, shown before confirming */
  getStatusImpact: async (id: number, status: MemberStatusValue): Promise<ApiResponse<MemberStatusImpact>> => {
    return api.get(`/members/${id}/status-impact?status=${status}`);
  },

  getStatusHistory: async (id: number): Promise<ApiResponse<MemberStatusHistoryEntry[]>> => {
    return api.get(`/members/${id}/status-history`);
  },

  /** Opens the printable member sheet PDF in a new tab; downloads it when the tab is blocked. */
  openSheetPdf: async (id: number): Promise<void> => {
    // Opened before the request so the browser still counts it as the user's click
    const tab = window.open('', '_blank');
    try {
      const response = await fetch(`${API_BASE}/members/${id}/sheet-pdf`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` },
      });
      if (!response.ok) throw new Error('Failed to download PDF');

      const match = response.headers.get('Content-Disposition')?.match(/filename="?([^";]+)"?/);
      const url = window.URL.createObjectURL(new Blob([await response.blob()], { type: 'application/pdf' }));
      if (tab) {
        tab.location.href = url;
      } else {
        const link = document.createElement('a');
        link.href = url;
        link.download = match?.[1] ?? `fisa_membru_${id}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
      setTimeout(() => window.URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      tab?.close();
      throw error;
    }
  },
};
