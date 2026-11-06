import { api as apiClient } from '../api';

// ==================== Family Diagnostics ====================

export interface DuplicateFamilyMember {
  id: number;
  family_name: string;
  head_of_household_id: number | null;
  head_name: string | null;
  head_gender: string | null;
  member_count: number;
  spouse_id: number | null;
  spouse_name: string | null;
}

export interface DuplicateFamilyGroup {
  duplicateId: string;
  families: DuplicateFamilyMember[];
  reason: string;
}

export interface MergeFamiliesResult {
  mergedCount: number;
}

// ==================== Member Diagnostics ====================

export interface DuplicateMember {
  id: number;
  first_name: string;
  last_name: string;
  full_name: string;
  birth_date: string;
  email: string | null;
  phone_number: string | null;
  family_id: number | null;
  family_name: string | null;
  is_registered_member: boolean;
  has_user_account: boolean;
}

export interface DuplicateMemberGroup {
  duplicateId: string;
  members: DuplicateMember[];
  reason: string;
}

export interface MergeMembersResult {
  transferredRelationships: number;
  transferredUser: boolean;
}

export interface DuplicateContactMember {
  id: number;
  first_name: string;
  last_name: string;
  full_name: string;
  email: string | null;
  phone_number: string | null;
  family_id: number | null;
  family_name: string | null;
  is_registered_member: boolean;
}

export interface DuplicateContactGroup {
  duplicateId: string;
  contactValue: string;
  contactType: 'email' | 'phone';
  members: DuplicateContactMember[];
  reason: string;
}

export interface EmptyFamily {
  id: number;
  family_name: string;
  head_of_household_id: number | null;
  head_name: string | null;
  total_members: number;
  inactive_members: number;
  reason: string;
}

export const diagnosticsApi = {
  // ==================== Families ====================

  getDuplicateFamilies: async (): Promise<DuplicateFamilyGroup[]> => {
    const response = await apiClient.get<DuplicateFamilyGroup[]>('/diagnostics/families/duplicates');
    return response.data as DuplicateFamilyGroup[];
  },

  mergeFamilies: async (
    keepFamilyId: number,
    removeFamilyId: number,
    newHeadOfHouseholdId?: number
  ): Promise<MergeFamiliesResult> => {
    const response = await apiClient.post<MergeFamiliesResult>('/diagnostics/families/merge', {
      keepFamilyId,
      removeFamilyId,
      newHeadOfHouseholdId,
    });
    return response.data as MergeFamiliesResult;
  },

  // ==================== Members ====================

  getDuplicateMembers: async (): Promise<DuplicateMemberGroup[]> => {
    const response = await apiClient.get<DuplicateMemberGroup[]>('/diagnostics/members/duplicates');
    return response.data as DuplicateMemberGroup[];
  },

  mergeMembers: async (keepMemberId: number, removeMemberId: number): Promise<MergeMembersResult> => {
    const response = await apiClient.post<MergeMembersResult>('/diagnostics/members/merge', {
      keepMemberId,
      removeMemberId,
    });
    return response.data as MergeMembersResult;
  },

  // ==================== Contacts ====================

  getDuplicatePhones: async (): Promise<DuplicateContactGroup[]> => {
    const response = await apiClient.get<DuplicateContactGroup[]>('/diagnostics/contacts/duplicate-phones');
    return response.data as DuplicateContactGroup[];
  },

  getDuplicateEmails: async (): Promise<DuplicateContactGroup[]> => {
    const response = await apiClient.get<DuplicateContactGroup[]>('/diagnostics/contacts/duplicate-emails');
    return response.data as DuplicateContactGroup[];
  },

  // ==================== Empty Families ====================

  getEmptyFamilies: async (): Promise<EmptyFamily[]> => {
    const response = await apiClient.get<EmptyFamily[]>('/diagnostics/families/empty');
    return response.data as EmptyFamily[];
  },

  deleteFamily: async (familyId: number): Promise<void> => {
    await apiClient.delete(`/diagnostics/families/${familyId}`);
  },
};
