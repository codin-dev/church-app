import type { SeedModule } from '../context';
import { addDays, ageOn, iso, sundayOnOrBefore } from '../dates';
import { ACCOUNT_INDEX } from '../accounts';

interface GroupPlan { name: string; description: string; size: number; minAge: number; maxAge: number }

const GROUPS: GroupPlan[] = [
  { name: 'Grupul de tineret', description: 'Tinerii care cântă la serviciile de seară și la întâlnirile de tineret.', size: 8, minAge: 16, maxAge: 32 },
  { name: 'Corul bisericii', description: 'Corul mare, la serviciile de dimineață și la sărbători.', size: 12, minAge: 25, maxAge: 65 },
  { name: 'Echipa de închinare', description: 'Grupul de închinare cu instrumentiști și solist.', size: 7, minAge: 18, maxAge: 50 },
];
const SERVICES = ['Dimineata', 'Seara'];
const UNAVAILABLE_REASONS = ['Concediu', 'Deplasare', 'Boală'];

interface Placed { slotId: number; groupIdx: number; date: string; service: string }

/**
 * Trupe de cântare cu membri (voce principală/de acompaniament, câțiva flotanți sau cu restricție de serviciu), o programare pe
 * 8 săptămâni cu rotație între trupe, înlocuiri și voci suplimentare. `cantaret@local.test` cântă în „Echipa de închinare”.
 * Publică `ids.singingGroups` și `ids.singingSchedules`.
 */
export const singingGroupsModule: SeedModule = {
  name: 'singingGroups',
  async run({ client, rng, today, ids, log }) {
    const secretaryUser = ids.users[ACCOUNT_INDEX.secretar];
    const { rows: linked } = await client.query(`SELECT member_id FROM users WHERE email = 'cantaret@local.test'`);
    const singerMember: number = linked[0].member_id;

    const { rows: people } = await client.query(
      `SELECT id, birth_date FROM members WHERE member_status = 'active' AND is_registered_member = true ORDER BY id`
    );
    const taken = new Set<number>([singerMember]);
    const groupIds: number[] = [];
    const membersOf: number[][] = [];
    let memberRows = 0;
    for (const [idx, plan] of GROUPS.entries()) {
      const { rows } = await client.query(
        `INSERT INTO singing_groups (name, description, created_at) VALUES ($1, $2, $3) RETURNING id`,
        [plan.name, plan.description, addDays(today, -400 + idx)]
      );
      groupIds.push(rows[0].id);
      const pool: number[] = people
        .filter(p => !taken.has(p.id) && ageOn(p.birth_date, today) >= plan.minAge && ageOn(p.birth_date, today) <= plan.maxAge)
        .map(p => p.id);
      const chosen = rng.shuffle(pool).slice(0, plan.size - (idx === 2 ? 1 : 0));
      if (idx === 2) chosen.unshift(singerMember);
      chosen.forEach(id => taken.add(id));
      membersOf.push(chosen);
      for (const [i, memberId] of chosen.entries()) {
        const restricted = i === chosen.length - 1 && rng.chance(0.7);
        await client.query(
          `INSERT INTO singing_group_members (singing_group_id, member_id, voice_type, is_floating, service_restriction) VALUES ($1, $2, $3, $4, $5)`,
          [rows[0].id, memberId, i < Math.ceil(chosen.length / 2) ? 'lead' : 'backup', i === chosen.length - 2, restricted ? rng.pick(SERVICES) : null]
        );
        memberRows++;
      }
    }

    const sunday = sundayOnOrBefore(today);
    const start = addDays(sunday, -28);
    const config = {
      days: [{ dayOfWeek: 0, services: SERVICES }],
      selectedGroupIds: groupIds,
      rules: { varyService: true },
    };
    const { rows: sched } = await client.query(
      `INSERT INTO singing_group_schedules (title, start_date, end_date, config, status, created_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 'published', $5, $6, $6) RETURNING id`,
      ['Programare trupe - toamnă', iso(start), iso(addDays(start, 55)), JSON.stringify(config), secretaryUser, addDays(start, -10)]
    );
    const scheduleId: number = sched[0].id;

    // Rotație: în fiecare duminică, fiecare serviciu primește altă trupă.
    const placed: Placed[] = [];
    for (let week = 0; week < 8; week++) {
      const date = iso(addDays(start, week * 7));
      for (const [s, service] of SERVICES.entries()) {
        const groupIdx = (week * SERVICES.length + s) % groupIds.length;
        const { rows } = await client.query(
          `INSERT INTO singing_group_slots (schedule_id, slot_date, service_label, singing_group_id, slot_order) VALUES ($1, $2, $3, $4, 0) RETURNING id`,
          [scheduleId, date, service, groupIds[groupIdx]]
        );
        placed.push({ slotId: rows[0].id, groupIdx, date, service });
      }
    }

    // Înlocuiri: un membru indisponibil e înlocuit de cineva din altă trupă (sau rămâne fără înlocuitor).
    let overrides = 0;
    for (const [i, slot] of rng.shuffle(placed).slice(0, 4).entries()) {
      const original = rng.pick(membersOf[slot.groupIdx]);
      const replacement = i === 3 ? null : rng.pick(membersOf[(slot.groupIdx + 1) % groupIds.length]);
      await client.query(
        `INSERT INTO member_unavailabilities (member_id, unavailable_date, reason, created_by, service_label)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
        [original, slot.date, rng.pick(UNAVAILABLE_REASONS), secretaryUser, slot.service]
      );
      await client.query(
        `INSERT INTO singing_group_slot_overrides (slot_id, original_member_id, replacement_member_id, reason) VALUES ($1, $2, $3, $4)`,
        [slot.slotId, original, replacement, replacement ? 'Indisponibil, înlocuit din altă trupă' : 'Indisponibil, fără înlocuitor']
      );
      overrides++;
    }

    // Voci suplimentare adăugate manual la câteva servicii.
    let extras = 0;
    for (const slot of rng.shuffle(placed).slice(0, 3)) {
      const candidates = membersOf.flat().filter(m => !membersOf[slot.groupIdx].includes(m));
      await client.query(
        `INSERT INTO singing_group_slot_extras (slot_id, member_id, reason) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [slot.slotId, rng.pick(candidates), 'Voce suplimentară pentru un serviciu special']
      );
      extras++;
    }

    ids.singingGroups = groupIds;
    ids.singingSchedules = [scheduleId];
    log(`singingGroups: ${groupIds.length} trupe, ${memberRows} membri, ${placed.length} sloturi, ${overrides} înlocuiri, ${extras} extra`);
  },
};
