import type { SeedModule } from '../context';
import { addDays, addYears, ageOn, iso, monthNameRo } from '../dates';
import { ACCOUNT_INDEX } from '../accounts';

const OTHER_ROLES = ['conducator', 'secretar', 'casier', 'cenzor', 'cenzor', 'membru', 'membru', 'membru'];

interface Plan { version: number; status: 'archived' | 'expired' | 'active'; yearsAgo: number; picks: [number, number] }

// Three terms of 4 years each; the current one started 18 months ago (version 3, the only active one).
const PLANS: Plan[] = [
  { version: 1, status: 'archived', yearsAgo: 9.5, picks: [6, 13] },
  { version: 2, status: 'expired', yearsAgo: 5.5, picks: [3, 11] },
  { version: 3, status: 'active', yearsAgo: 1.5, picks: [0, 8] },
];

/** Committees with members and history. Publishes `ids.committees` (versions 1, 2, 3) and `ids.committeeMembers` (the active committee). */
export const committeesModule: SeedModule = {
  name: 'committees',
  async run({ client, rng, today, ids, log }) {
    const adminUser = ids.users[ACCOUNT_INDEX.admin];
    const pastorId = ids.testAccountMembers[ACCOUNT_INDEX.pastor];
    const { rows } = await client.query(
      `SELECT id, birth_date, full_name FROM members
       WHERE member_status = 'active' AND is_registered_member = true AND gender = 'M' AND id <> $1 ORDER BY id`,
      [pastorId]
    );
    const pool = rng.shuffle<{ id: number; birth_date: Date; full_name: string }>(
      rows.filter(r => ageOn(r.birth_date, today) >= 28 && ageOn(r.birth_date, today) <= 72)
    );
    if (pool.length < 14) throw new Error('Prea puțini membri pentru a forma comitetele.');
    const names = new Map<number, string>(rows.map(r => [r.id, r.full_name]));

    const committeeIds: number[] = [];
    let memberCount = 0;
    let historyCount = 0;
    for (const plan of PLANS) {
      const start = addDays(addYears(today, -Math.floor(plan.yearsAgo)), -Math.round((plan.yearsAgo % 1) * 365));
      const end = addYears(start, 4);
      const election = addDays(start, -rng.int(5, 14));
      const parent = committeeIds[committeeIds.length - 1] ?? null;
      const name = `${monthNameRo(start)} ${start.getFullYear()} - ${monthNameRo(end)} ${end.getFullYear()}`;
      const { rows: c } = await client.query(
        `INSERT INTO committees (name, version, start_date, end_date, status, election_date, parent_committee_id, notes, created_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [name, plan.version, iso(start), iso(end), plan.status, iso(election), parent,
          `Mandat ${plan.version} ales în adunarea generală (date fictive).`, adminUser, start]
      );
      const committeeId = c[0].id;
      committeeIds.push(committeeId);

      const [from, to] = plan.picks;
      const team = [{ id: pastorId, role: 'pastor' }, ...pool.slice(from, to).map((p, i) => ({ id: p.id, role: OTHER_ROLES[i] }))];
      const history: [string, string, Date][] = [['created', `Comitetul "${name}" a fost creat`, start]];
      if (parent) history.push(['version_created', 'Versiune nouă creată pe baza mandatului anterior', start]);
      for (const m of team) {
        await client.query('INSERT INTO committee_members (committee_id, member_id, role, created_at) VALUES ($1, $2, $3, $4)',
          [committeeId, m.id, m.role, start]);
        history.push(['member_added', `${names.get(m.id) ?? 'Pastorul'} a fost adăugat ca ${m.role}`, addDays(start, 1)]);
        memberCount++;
      }
      if (plan.status === 'active') history.push(['role_changed', `${names.get(team[2].id)} a trecut la rolul de ${team[2].role}`, addDays(start, 90)]);
      if (plan.status !== 'active') history.push(['status_changed', `Starea comitetului: ${plan.status}`, end]);
      for (const [type, description, at] of history) {
        await client.query(
          'INSERT INTO committee_history (committee_id, action_type, description, changed_by, created_at) VALUES ($1, $2, $3, $4, $5)',
          [committeeId, type, description, adminUser, at]
        );
        historyCount++;
      }
      if (plan.status === 'active') {
        const { rows: m } = await client.query('SELECT member_id FROM committee_members WHERE committee_id = $1 ORDER BY id', [committeeId]);
        ids.committeeMembers = m.map(r => r.member_id);
      }
    }
    ids.committees = committeeIds;
    log(`committees: ${committeeIds.length} comitete, ${memberCount} membri, ${historyCount} intrări de istoric`);
  },
};
