import { api as apiClient } from '../api';

export interface ChurchServant {
  id: number;
  first_name: string;
  last_name: string;
  full_name: string;
  church_position: string;
  email: string | null;
  phone_number: string | null;
  gender: 'M' | 'F';
  /** Whether its servant type signs documents; with leads_church it can be picked as the main pastor */
  signs_documents: boolean;
  leads_church: boolean;
  /** A leader with an account that lacks the Pastor role: an administrator gives it from Utilizatori */
  /** The next fields come only for users who can manage leaders */
  leaderWithoutRole?: boolean;
  accountUserId?: number;
  leaderRoleName?: string | null;
  /** The role is pending: it comes with the account's first password change */
  rolePendingPasswordChange?: boolean;
}

export interface EligibleMember {
  id: number;
  first_name: string;
  last_name: string;
  full_name: string;
  church_position: string | null;
  gender: 'M' | 'F';
}

export interface DocumentSignatories {
  seniorPastor: { id: number; full_name: string } | null;
  secretary: { id: number; full_name: string } | null;
}

export const churchServantsApi = {
  /**
   * Get all church servants
   * Accessible by all authenticated users
   */
  getAllServants: async (): Promise<ChurchServant[]> => {
    const response = await apiClient.get<ChurchServant[]>('/church-servants');
    return response.data as ChurchServant[];
  },

  /**
   * Get eligible members for church servant roles
   * Admin only
   */
  getEligibleMembers: async (): Promise<EligibleMember[]> => {
    const response = await apiClient.get<EligibleMember[]>('/church-servants/eligible');
    return response.data as EligibleMember[];
  },

  /**
   * Update a member's church position
   * Admin only
   */
  /** The main pastor and the secretary named on printed documents */
  getSignatories: async (): Promise<DocumentSignatories> => {
    const response = await apiClient.get<DocumentSignatories>('/church-servants/signatories');
    return response.data as DocumentSignatories;
  },

  updateSignatories: async (seniorPastorId: number | null, secretaryId: number | null): Promise<void> => {
    await apiClient.put('/church-servants/signatories', { seniorPastorId, secretaryId });
  },

  /** Returns why the Pastor role was not given yet (the account still has a temporary password), if so */
  updateMemberPosition: async (memberId: number, churchPosition: string | null): Promise<string | null> => {
    const response = await apiClient.put(`/church-servants/${memberId}/position`, {
      church_position: churchPosition,
    }) as { roleWithheldMessage?: string };
    return response.roleWithheldMessage ?? null;
  },
};
