import { api } from '../api';

/** A committee role. `key` is stable and is what committee members store; `label` is editable. A role gives no access. */
export interface CommitteeRoleItem {
  key: string;
  label: string;
  sortOrder: number;
  /** Committee members holding it, in any committee */
  memberCount: number;
}

export interface CommitteeRoleInput {
  label: string;
  sortOrder?: number;
}

export const committeeRolesApi = {
  list: async (): Promise<CommitteeRoleItem[]> => {
    const response = await api.get<CommitteeRoleItem[]>('/committee-roles');
    return (response.data ?? []) as CommitteeRoleItem[];
  },

  create: (input: CommitteeRoleInput) => api.post<CommitteeRoleItem>('/committee-roles', input),

  update: (key: string, input: CommitteeRoleInput) => api.put<CommitteeRoleItem>(`/committee-roles/${encodeURIComponent(key)}`, input),

  remove: (key: string) => api.delete<void>(`/committee-roles/${encodeURIComponent(key)}`),
};
