/**
 * Test accounts of the local database. For development only: the @local.test domain cannot receive real email,
 * and the password below is used nowhere outside the local database created by the seed.
 */
export const LOCAL_PASSWORD = 'Local-Dev-2026!';

export interface TestAccount {
  email: string;
  roles: string[];
  /** `false` = account without a member record (`users.member_id` NULL). */
  linkedMember: boolean;
}

export const TEST_ACCOUNTS: TestAccount[] = [
  { email: 'admin@local.test', roles: ['admin'], linkedMember: true },
  { email: 'secretar@local.test', roles: ['secretary'], linkedMember: true },
  { email: 'pastor@local.test', roles: ['pastor'], linkedMember: true },
  { email: 'membru@local.test', roles: ['member'], linkedMember: true },
  { email: 'nelegat@local.test', roles: ['member'], linkedMember: false },
  // `cantaret_view` gives view_songs; membership of a group is added by the singing seed.
  { email: 'cantaret@local.test', roles: ['member', 'cantaret_view'], linkedMember: true },
];

/** Position of each account in `ctx.ids.users` and `ctx.ids.testAccountMembers`. */
export const ACCOUNT_INDEX = {
  admin: 0, secretar: 1, pastor: 2, membru: 3, nelegat: 4, cantaret: 5,
} as const;
