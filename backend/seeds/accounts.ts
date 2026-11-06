/**
 * Conturile de test ale bazei locale. Doar pentru dezvoltare: domeniul @local.test nu poate primi email real,
 * iar parola de mai jos nu se folosește nicăieri în afara bazei locale create de seed.
 */
export const LOCAL_PASSWORD = 'Local-Dev-2026!';

export interface TestAccount {
  email: string;
  roles: string[];
  /** `false` = cont fără fișă de membru (`users.member_id` NULL). */
  linkedMember: boolean;
}

export const TEST_ACCOUNTS: TestAccount[] = [
  { email: 'admin@local.test', roles: ['admin'], linkedMember: true },
  { email: 'secretar@local.test', roles: ['secretary'], linkedMember: true },
  { email: 'pastor@local.test', roles: ['pastor'], linkedMember: true },
  { email: 'membru@local.test', roles: ['member'], linkedMember: true },
  { email: 'nelegat@local.test', roles: ['member'], linkedMember: false },
  // `cantaret_view` dă view_songs; apartenența la o trupă o adaugă seed-ul de cântări.
  { email: 'cantaret@local.test', roles: ['member', 'cantaret_view'], linkedMember: true },
];

/** Poziția fiecărui cont în `ctx.ids.users` și `ctx.ids.testAccountMembers`. */
export const ACCOUNT_INDEX = {
  admin: 0, secretar: 1, pastor: 2, membru: 3, nelegat: 4, cantaret: 5,
} as const;
