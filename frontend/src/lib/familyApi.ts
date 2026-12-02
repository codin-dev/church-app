import { api } from './api';
import { ApiResponse } from '@/types';

export interface FamilyStats {
  id: number;
  family_name: string;
  head_name: string;
  member_count: number;
}

export interface FamilyMember {
  id: number;
  full_name: string;
  birth_date: string;
  email?: string;
  phone_number?: string;
  relationship_type: 'head' | 'spouse' | 'child';
  related_member_id?: number;
}

export interface Family {
  id: number;
  family_name: string;
  head_of_household_id?: number;
  marriage_date?: string | null;
  created_at: string;
  updated_at: string;
}

export interface FamilyRelationship {
  id: number;
  family_id: number;
  member_id: number;
  relationship_type: string;
  related_member_id?: number;
  non_member_spouse_name?: string;
  non_member_spouse_is_alive?: boolean;
}

export interface FamilyWithRelationships {
  family: Family;
  members: any[]; // Members from backend
  relationships: FamilyRelationship[];
  headOfHousehold: any | null;
}

export interface CreateFamilyRequest {
  familyName: string;
  headOfHouseholdId: number;
  spouseId?: number;
  childrenIds?: number[];
  /** Spouse who is not a church member: only the name is kept */
  spouseName?: string;
}

export interface AddMemberRequest {
  memberId: number;
  relationshipType: 'spouse' | 'child';
  relatedMemberId?: number;
}

export interface MemberFamily {
  id: number;
  family_name: string;
  member_count: number;
  relationship_type: string;
}

export const familyApi = {
  // Get all families with stats
  getAllStats: async (): Promise<ApiResponse<FamilyStats[]>> => {
    return api.get('/families/stats');
  },

  // Get family with all members and relationships
  getById: async (id: number): Promise<ApiResponse<FamilyWithRelationships>> => {
    return api.get(`/families/${id}/relationships`);
  },

  // Create family with relationships
  create: async (data: CreateFamilyRequest): Promise<ApiResponse<Family>> => {
    return api.post('/families/with-relationships', data);
  },

  // Update family name
  updateName: async (id: number, familyName: string): Promise<ApiResponse<void>> => {
    return api.put(`/families/${id}`, { familyName });
  },

  // Update head of household
  updateHead: async (id: number, headOfHouseholdId: number): Promise<ApiResponse<void>> => {
    return api.put(`/families/${id}/head`, { headOfHouseholdId });
  },

  // Name of the head's spouse who is not a church member (empty removes it)
  updateSpouseName: async (id: number, spouseName: string): Promise<ApiResponse<void>> => {
    return api.put(`/families/${id}/spouse-name`, { spouseName });
  },

  // Update marriage date
  updateMarriageDate: async (id: number, marriageDate: string | null): Promise<ApiResponse<void>> => {
    return api.put(`/families/${id}/marriage-date`, { marriageDate });
  },

  // Add member to family
  addMember: async (id: number, data: AddMemberRequest): Promise<ApiResponse<void>> => {
    return api.post(`/families/${id}/members`, data);
  },

  // Remove member from family
  removeMember: async (id: number, memberId: number): Promise<ApiResponse<void>> => {
    return api.delete(`/families/${id}/members/${memberId}`);
  },

  // Delete family (only if empty)
  delete: async (id: number): Promise<ApiResponse<void>> => {
    return api.delete(`/families/${id}`);
  },

  // Get all families for a specific member
  getFamiliesByMember: async (memberId: number): Promise<ApiResponse<MemberFamily[]>> => {
    return api.get(`/families/member/${memberId}`);
  },

  // Add dependent (child) to family with minimal required fields
  addDependent: async (id: number, data: {
    first_name: string;
    last_name: string;
    birth_date: string;
    gender: 'M' | 'F';
  }): Promise<ApiResponse<any>> => {
    return api.post(`/families/${id}/dependents`, data);
  },
};
