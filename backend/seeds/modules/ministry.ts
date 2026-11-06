import type { SeedModule } from '../context';
import { ageOn } from '../dates';
import { ACCOUNT_INDEX } from '../accounts';

/**
 * Servants and ministry roles. `ministry_roles` (Predică, Indemn) comes from migrations; this assigns the
 * roles to adult baptised men. The servant types come from the template applied by the `settings` module (the `servant_types` table stays empty on a database
 * without users, migration 078; it is filled in here if missing), and `church_position` is set (Pastor, Prezbiter, Diacon).
 * Publishes `ids.ministryRoles` (the ids from `ministry_roles`, ascending) and `ids.servants`.
 */
export const ministryModule: SeedModule = {
  name: 'ministry',
  async run({ client, rng, today, ids, log }) {
    const { rows: roleRows } = await client.query('SELECT id, name FROM ministry_roles ORDER BY id');
    const roleId = new Map<string, number>(roleRows.map(r => [r.name, r.id]));
    ids.ministryRoles = roleRows.map(r => r.id);
    if (!roleId.has('Predică') || !roleId.has('Indemn')) throw new Error('Rolurile "Predică" și "Indemn" lipsesc (migrația 040?)');

    const { rows } = await client.query(
      `SELECT id, birth_date FROM members
       WHERE gender = 'M' AND member_status = 'active' AND is_registered_member = true ORDER BY id`
    );
    const pastorId = ids.testAccountMembers[ACCOUNT_INDEX.pastor];
    const men: number[] = rows.filter(r => ageOn(r.birth_date, today) >= 20).map(r => r.id);
    const olderThan = (minAge: number): number[] =>
      rows.filter(r => r.id !== pastorId && ageOn(r.birth_date, today) >= minAge).map(r => r.id);

    // The usual types; only Pastor leads and signs
    const types: Array<[string, number, boolean]> = [['Pastor', 1, true], ['Prezbiter', 2, false], ['Diacon', 3, false]];
    for (const [name, order, leader] of types) {
      await client.query(
        `INSERT INTO servant_types (name, sort_order, leads_church, signs_documents, requires_male)
         VALUES ($1, $2, $3, $3, true) ON CONFLICT (name) DO NOTHING`,
        [name, order, leader]
      );
    }

    // Ministers: a pastor (the test account), 3 elders and 4 deacons.
    const servants = new Map<number, string>([[pastorId, 'Pastor']]);
    rng.shuffle(olderThan(45)).slice(0, 3).forEach(id => servants.set(id, 'Prezbiter'));
    rng.shuffle(olderThan(30).filter(id => !servants.has(id))).slice(0, 4).forEach(id => servants.set(id, 'Diacon'));
    for (const [id, position] of servants) {
      await client.query('UPDATE members SET church_position = $1 WHERE id = $2', [position, id]);
    }

    let assigned = 0;
    for (const id of men) {
      const servant = servants.has(id);
      const roles: string[] = [];
      if (servant || rng.chance(0.85)) roles.push('Indemn');
      if (servant || rng.chance(0.3)) roles.push('Predică');
      for (const name of roles) {
        await client.query('INSERT INTO member_ministry_roles (member_id, ministry_role_id) VALUES ($1, $2)', [id, roleId.get(name)]);
      }
      if (roles.length > 0) assigned++;
    }
    ids.servants = [...servants.keys()];
    log(`ministry: ${assigned} membri cu roluri în slujire, ${servants.size} slujitori`);
  },
};
