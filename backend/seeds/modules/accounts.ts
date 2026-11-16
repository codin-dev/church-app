import bcrypt from 'bcrypt';
import type { SeedModule } from '../context';
import { addDays, ageOn } from '../dates';
import { KINDS } from '../population';
import { ACCOUNT_INDEX, LOCAL_PASSWORD, TEST_ACCOUNTS } from '../accounts';

interface Candidate { id: number; kind: string; age: number }

const NOTIFICATIONS: { to: keyof typeof ACCOUNT_INDEX; title: string; message: string; type: string; ago: number; read: boolean }[] = [
  { to: 'admin', title: 'Bun venit', message: 'Baza locală a fost populată cu date fictive.', type: 'info', ago: 1, read: false },
  { to: 'admin', title: 'Cerere nouă de înscriere', message: 'O cerere de înscriere așteaptă aprobarea.', type: 'registration', ago: 2, read: false },
  { to: 'admin', title: 'Copie de siguranță', message: 'Ultima copie de siguranță a rulat cu succes.', type: 'system', ago: 6, read: true },
  { to: 'secretar', title: 'Cerere de adeverință', message: 'Un membru a cerut o adeverință de membru.', type: 'certificate', ago: 1, read: false },
  { to: 'secretar', title: 'Proces-verbal în lucru', message: 'Ultimul proces-verbal este încă ciornă.', type: 'reminder', ago: 3, read: false },
  { to: 'pastor', title: 'Cerere de botez', message: 'A fost trimisă o cerere de botez.', type: 'baptism', ago: 2, read: false },
  { to: 'pastor', title: 'Ședință de comitet', message: 'Reamintire: ședința comitetului are loc săptămâna aceasta.', type: 'reminder', ago: 4, read: true },
  { to: 'membru', title: 'Contribuție înregistrată', message: 'Mulțumim pentru contribuția la proiect.', type: 'info', ago: 5, read: true },
  { to: 'cantaret', title: 'Programare nouă', message: 'Ai fost programat la cântare duminica viitoare.', type: 'schedule', ago: 1, read: false },
];

/**
 * Creates the six accounts of `TEST_ACCOUNTS`, linked to suitable members, and a few notifications.
 * Publishes `ids.users` and `ids.testAccountMembers` (the member id, 0 = account without a record), in the order of `TEST_ACCOUNTS`.
 */
export const accountsModule: SeedModule = {
  name: 'accounts',
  async run({ client, ids, today, log }) {
    const { rows } = await client.query(
      `SELECT id, birth_date FROM members WHERE member_status = 'active' AND is_registered_member = true`
    );
    const born = new Map<number, Date>(rows.map(r => [r.id, r.birth_date]));
    const candidates: Candidate[] = ids.members
      .map((id, i) => ({ id, kind: KINDS[ids.memberKind[i]], age: born.has(id) ? ageOn(born.get(id)!, today) : -1 }))
      .filter(c => c.age >= 0);

    const used = new Set<number>();
    const choose = (kinds: string[], min: number, max: number): number => {
      const found = candidates.find(c => !used.has(c.id) && kinds.includes(c.kind) && c.age >= min && c.age <= max);
      if (!found) throw new Error(`Nu există un membru potrivit (${kinds.join('/')}, ${min}-${max} ani) pentru un cont de test.`);
      used.add(found.id);
      return found.id;
    };
    const memberFor: Record<keyof typeof ACCOUNT_INDEX, number> = {
      admin: choose(['husband'], 35, 60),
      secretar: choose(['wife'], 30, 60),
      pastor: choose(['husband'], 45, 65),
      membru: choose(['wife', 'husband'], 28, 50),
      nelegat: 0,
      cantaret: choose(['single', 'child', 'wife'], 18, 40),
    };

    const hash = await bcrypt.hash(LOCAL_PASSWORD, 10);
    const roleRows = await client.query('SELECT id, name FROM roles');
    const roleId = new Map<string, number>(roleRows.rows.map(r => [r.name, r.id]));
    const consentDate = addDays(today, -30);

    const userIds: number[] = [];
    const memberIds: number[] = [];
    for (const [key, idx] of Object.entries(ACCOUNT_INDEX) as [keyof typeof ACCOUNT_INDEX, number][]) {
      const account = TEST_ACCOUNTS[idx];
      const memberId = account.linkedMember ? memberFor[key] : null;
      const { rows: u } = await client.query(
        `INSERT INTO users (email, password, member_id, is_active, gdpr_consent_given, gdpr_consent_date,
           gdpr_consent_ip, privacy_policy_version, terms_version)
         VALUES ($1, $2, $3, true, true, $4, '127.0.0.1', '1.0', '1.0') RETURNING id`,
        [account.email, hash, memberId, consentDate]
      );
      userIds[idx] = u[0].id;
      memberIds[idx] = memberId ?? 0;
      for (const role of account.roles) {
        if (!roleId.has(role)) throw new Error(`Rolul "${role}" nu există (migrațiile?)`);
        await client.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)', [u[0].id, roleId.get(role)]);
      }
      // The member record carries the same email, so the profile is consistent with the account.
      if (memberId) await client.query('UPDATE members SET email = $1 WHERE id = $2', [account.email, memberId]);
    }

    // Former members were moved out by the administrator.
    await client.query(`UPDATE members SET moved_by = $1 WHERE member_status <> 'active'`, [userIds[ACCOUNT_INDEX.admin]]);

    for (const n of NOTIFICATIONS) {
      await client.query(
        `INSERT INTO notifications (user_id, title, message, type, is_read, created_at) VALUES ($1, $2, $3, $4, $5, $6)`,
        [userIds[ACCOUNT_INDEX[n.to]], n.title, n.message, n.type, n.read, addDays(today, -n.ago)]
      );
    }

    // The account without a member card is named by its display name.
    await client.query(`UPDATE users SET display_name = 'Voluntar Media' WHERE id = $1`, [userIds[ACCOUNT_INDEX.nelegat]]);

    const ACCESS_AUDIT: { to: keyof typeof ACCOUNT_INDEX; role: string; ago: number }[] = [
      { to: 'secretar', role: 'secretary', ago: 20 },
      { to: 'pastor', role: 'pastor', ago: 18 },
      { to: 'cantaret', role: 'cantaret_view', ago: 7 },
    ];
    const displayNames = await client.query('SELECT name, display_name FROM roles');
    const displayName = new Map<string, string>(displayNames.rows.map(r => [r.name, r.display_name]));
    for (const a of ACCESS_AUDIT) {
      await client.query(
        `INSERT INTO access_audit_log (actor_user_id, action, target_user_id, target_role_id, details, created_at)
         VALUES ($1, 'role_assigned', $2, $3, $4, $5)`,
        [userIds[ACCOUNT_INDEX.admin], userIds[ACCOUNT_INDEX[a.to]], roleId.get(a.role),
          JSON.stringify({ roleName: displayName.get(a.role) }), addDays(today, -a.ago)]
      );
    }

    // One account activated online that waits in «Cereri de activare» (invented member, placeholder login).
    const claimant = choose(['wife', 'husband', 'single'], 25, 70);
    const { rows: claimRows } = await client.query(
      `UPDATE members SET phone_number = '0722 000 999' WHERE id = $1 RETURNING id`, [claimant]
    );
    await client.query(
      `INSERT INTO users (email, password, member_id, is_active, approval_status, claim_channel, claim_contact,
         claim_requested_at, gdpr_consent_given, gdpr_consent_date, gdpr_consent_ip, privacy_policy_version, terms_version)
       VALUES ('40722000999@temp.invalid', $1, $2, false, 'pending', 'phone', '+40722000999', $3, true, $4, '127.0.0.1', '1.0', '1.0')`,
      [hash, claimRows[0].id, addDays(today, -1), addDays(today, -1)]
    );

    ids.users = userIds;
    ids.testAccountMembers = memberIds;
    log(`users: ${userIds.length} conturi de test, ${NOTIFICATIONS.length} notificări, ${ACCESS_AUDIT.length} intrări în jurnalul de acces, 1 cerere de activare`);
  },
};
