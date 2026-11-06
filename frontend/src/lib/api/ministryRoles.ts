import { api } from '../api';

export interface MinistryRole {
  id: number;
  name: string;
  description: string | null;
}

export interface MemberMinistryRole {
  role_id: number;
  role_name: string;
  role_description: string | null;
}

export interface MemberWithMinistryRole {
  id: number;
  first_name: string;
  last_name: string;
  full_name: string;
}

export const ministryRolesApi = {
  getAll: async () => {
    return api.get<MinistryRole[]>('/ministry-roles');
  },

  getMemberRoles: async (memberId: number) => {
    return api.get<MemberMinistryRole[]>(`/ministry-roles/members/${memberId}`);
  },

  setMemberRoles: async (memberId: number, roleIds: number[]) => {
    return api.put<void>(`/ministry-roles/members/${memberId}`, { roleIds });
  },

  getMembersByRole: async (roleId: number) => {
    return api.get<MemberWithMinistryRole[]>(`/ministry-roles/${roleId}/members`);
  },
};
