import { api } from '../api';

/** A servant type and what it allows; members.church_position holds its name. */
export interface ServantType {
  id: number;
  name: string;
  sortOrder: number;
  /** The account of a member of this type gets the Pastor access role */
  leadsChurch: boolean;
  /** Can be picked as the main pastor on printed documents */
  signsDocuments: boolean;
  /** Only men can hold it */
  requiresMale: boolean;
  memberCount: number;
}

export type ServantTypeInput = Omit<ServantType, 'id' | 'memberCount'>;

/** What this user may do with leading positions (the Pastor role, or an administrator while nobody holds it) */
export interface ServantTypesAccess {
  canManageLeaders: boolean;
  /** The Pastor role as Utilizatori shows it */
  leaderRoleName: string | null;
  /** The Senior pastor role as Utilizatori shows it */
  seniorPastorRoleName: string | null;
}

export const servantTypesApi = {
  access: async (): Promise<ServantTypesAccess> => {
    const response = await api.get<ServantTypesAccess>('/servant-types/access');
    return (response.data ?? { canManageLeaders: false, leaderRoleName: null, seniorPastorRoleName: null }) as ServantTypesAccess;
  },

  list: async (): Promise<ServantType[]> => {
    const response = await api.get<ServantType[]>('/servant-types');
    return (response.data ?? []) as ServantType[];
  },

  create: (input: ServantTypeInput) => api.post<ServantType>('/servant-types', input),

  update: (id: number, input: ServantTypeInput) => api.put<ServantType>(`/servant-types/${id}`, input),

  remove: (id: number) => api.delete<void>(`/servant-types/${id}`),
};
