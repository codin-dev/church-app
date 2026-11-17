// Access management DTOs. Mirrored in frontend/src/lib/api/access.ts — keep the names identical.

export type Level = 'none' | 'view' | 'edit' | 'full';
export type ZoneGroup = 'ministry' | 'secretariat' | 'communication' | 'assets' | 'admin';

export interface ZoneDef {
  key: string;
  group: ZoneGroup;
  label: string;
  /** Each level lists only its own permissions; lower levels are added by cumulativePermissions. */
  levels: Partial<Record<Exclude<Level, 'none'>, string[]>>;
  /** The extra toggle: usually approval, for some zones another single right (see approveLabel). */
  approve?: string;
  /** Text for the extra toggle when it is not approval, e.g. "poate anula numere". */
  approveLabel?: string;
}

export interface ZoneState {
  zoneKey: string;
  level: Level;
  canApprove: boolean;
  /** The role holds zone permissions that do not match a level exactly. */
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

export interface NewAuditEntry {
  actorUserId: number | null;
  action: AuditAction;
  targetUserId?: number;
  targetRoleId?: number;
  details?: Record<string, unknown>;
}

export interface MemberOptionDto {
  id: number;
  name: string;
  email: string | null;
}
