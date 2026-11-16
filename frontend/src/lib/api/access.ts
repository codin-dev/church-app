import { api } from '../api';

// Mirrors backend/src/types/access.ts — keep the names identical.

export type Level = 'none' | 'view' | 'edit' | 'full';
export type ZoneGroup = 'ministry' | 'secretariat' | 'communication' | 'assets' | 'admin';

export interface ZoneDef {
  key: string;
  group: ZoneGroup;
  label: string;
  levels: Partial<Record<Exclude<Level, 'none'>, string[]>>;
  approve?: string;
  /** Text for the extra toggle when it is not approval, e.g. "poate anula numere". */
  approveLabel?: string;
}

export interface ZoneState {
  zoneKey: string;
  level: Level;
  canApprove: boolean;
  custom: boolean;
}

export interface RoleRef {
  id: number;
  key: string;
  displayName: string;
}

export interface EffectiveAccessDto {
  zoneKey: string;
  label: string;
  level: Level;
  canApprove: boolean;
  approveLabel?: string;
  sources: RoleRef[];
}

export interface UserListItemDto {
  id: number;
  name: string;
  email: string;
  hasRealEmail: boolean;
  isActive: boolean;
  /** Activated online and waiting for approval in «Cereri de activare». */
  pendingApproval: boolean;
  lastLoginAt: string | null;
  memberId: number | null;
  phone: string | null;
  roles: RoleRef[];
}

export type AuditAction =
  | 'role_assigned' | 'role_revoked' | 'role_created' | 'role_updated' | 'role_deleted'
  | 'role_permissions_changed' | 'user_invited' | 'user_deactivated' | 'user_reactivated'
  | 'user_sessions_revoked' | 'password_reset_sent' | 'user_member_linked' | 'account_created' | 'user_email_changed'
  | 'recovery_kit_downloaded';

export interface UserDetailDto extends UserListItemDto {
  hasPasskey: boolean;
  isFullAccess: boolean;
  effective: EffectiveAccessDto[];
}

export interface RoleSummaryDto {
  id: number;
  key: string;
  displayName: string;
  description: string | null;
  isSystem: boolean;
  isAdmin: boolean;
  userCount: number;
  sampleUsers: { id: number; name: string; initials: string }[];
  summary: string;
}

export interface RoleDetailDto extends RoleSummaryDto {
  permissions: string[];
  zones: ZoneState[];
}

export interface WhoCanDto {
  permission: string;
  description: string;
  people: { userId: number; name: string; roles: RoleRef[] }[];
}

export interface MemberOptionDto {
  id: number;
  name: string;
  email: string | null;
}

export interface ZonesDto {
  zones: ZoneDef[];
  groupLabels: Record<ZoneGroup, string>;
  descriptions: Record<string, string>;
}

export interface InviteInput {
  email: string;
  memberId?: number;
  displayName?: string;
  roleIds: number[];
}

export interface RoleInput {
  displayName: string;
  description: string | null;
  permissions: string[];
}

function required<T>(data: T | undefined, message: string): T {
  if (data === undefined || data === null) throw new Error(message);
  return data;
}

const userPath = (id: number) => `/access/users/${id}`;

export const accessApi = {
  listUsers: async (): Promise<UserListItemDto[]> => (await api.get<UserListItemDto[]>('/access/users')).data ?? [],

  getUser: async (id: number): Promise<UserDetailDto> =>
    required((await api.get<UserDetailDto>(userPath(id))).data, 'Utilizatorul nu a fost găsit.'),

  assignRole: async (id: number, roleId: number): Promise<UserDetailDto> =>
    required((await api.put<UserDetailDto>(`${userPath(id)}/roles/${roleId}`, {})).data, 'Rolul nu a putut fi dat.'),

  revokeRole: async (id: number, roleId: number): Promise<UserDetailDto> =>
    required((await api.delete<UserDetailDto>(`${userPath(id)}/roles/${roleId}`)).data, 'Rolul nu a putut fi scos.'),

  deactivate: async (id: number): Promise<UserDetailDto> =>
    required((await api.post<UserDetailDto>(`${userPath(id)}/deactivate`, {})).data, 'Contul nu a putut fi dezactivat.'),

  reactivate: async (id: number): Promise<UserDetailDto> =>
    required((await api.post<UserDetailDto>(`${userPath(id)}/reactivate`, {})).data, 'Contul nu a putut fi reactivat.'),

  revokeSessions: async (id: number): Promise<UserDetailDto> =>
    required((await api.post<UserDetailDto>(`${userPath(id)}/revoke-sessions`, {})).data, 'Deconectarea nu a reușit.'),

  sendPasswordReset: async (id: number): Promise<UserDetailDto> =>
    required((await api.post<UserDetailDto>(`${userPath(id)}/send-password-reset`, {})).data, 'Linkul nu a putut fi trimis.'),

  changeEmail: async (id: number, email: string): Promise<UserDetailDto> =>
    required((await api.put<UserDetailDto>(`${userPath(id)}/email`, { email })).data, 'Emailul nu a putut fi schimbat.'),

  linkMember: async (id: number, memberId: number): Promise<UserDetailDto> =>
    required((await api.put<UserDetailDto>(`${userPath(id)}/member`, { memberId })).data, 'Legătura nu a putut fi făcută.'),

  invite: async (input: InviteInput): Promise<{ userId: number }> =>
    required((await api.post<{ userId: number }>('/access/users/invite', input)).data, 'Invitația nu a putut fi trimisă.'),

  membersWithoutAccount: async (search: string): Promise<MemberOptionDto[]> =>
    (await api.get<MemberOptionDto[]>(`/access/members-without-account?search=${encodeURIComponent(search)}`)).data ?? [],

  listRoles: async (): Promise<RoleSummaryDto[]> => (await api.get<RoleSummaryDto[]>('/access/roles')).data ?? [],

  getRole: async (id: number): Promise<RoleDetailDto> =>
    required((await api.get<RoleDetailDto>(`/access/roles/${id}`)).data, 'Rolul nu a fost găsit.'),

  createRole: async (input: RoleInput): Promise<RoleDetailDto> =>
    required((await api.post<RoleDetailDto>('/access/roles', input)).data, 'Rolul nu a putut fi creat.'),

  updateRole: async (id: number, input: Partial<RoleInput>): Promise<RoleDetailDto> =>
    required((await api.put<RoleDetailDto>(`/access/roles/${id}`, input)).data, 'Rolul nu a putut fi salvat.'),

  deleteRole: async (id: number): Promise<void> => {
    await api.delete<void>(`/access/roles/${id}`);
  },

  duplicateRole: async (id: number): Promise<RoleDetailDto> =>
    required((await api.post<RoleDetailDto>(`/access/roles/${id}/duplicate`, {})).data, 'Rolul nu a putut fi copiat.'),

  getZones: async (): Promise<ZonesDto> =>
    required((await api.get<ZonesDto>('/access/zones')).data, 'Zonele nu au putut fi încărcate.'),

  whoCan: async (permission: string): Promise<WhoCanDto> =>
    required((await api.get<WhoCanDto>(`/access/who-can?permission=${encodeURIComponent(permission)}`)).data,
      'Nu am putut afla cine are permisiunea.'),
};
