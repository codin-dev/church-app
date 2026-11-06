import type { SeedModule, SeedContext } from '../context';
import { addDays, iso, sundayOnOrBefore } from '../dates';
import { ACCOUNT_INDEX } from '../accounts';

interface RoleType { id: number; name: string; ministryRoleId: number; count: number }
interface DayPlan { dayOfWeek: number; services: string[] }

const REASONS = ['Concediu', 'Deplasare', 'Boală', 'Serviciu la locul de muncă', 'Vizită în familie', 'Examen'];

/** Rotește oamenii cu cele mai puține sloturi, ocolind indisponibilitățile și evitând aceeași persoană de două ori în aceeași zi. */
async function buildSchedule(
  { client, rng, today, ids }: SeedContext,
  opts: { title: string; start: Date; weeks: number; days: DayPlan[]; status: string; roles: RoleType[]; pools: Map<number, number[]>; gapChance: number },
): Promise<{ id: number; slots: number }> {
  const end = addDays(opts.start, opts.weeks * 7 - 1);
  const config = {
    days: opts.days,
    roleTypes: opts.roles.map(r => ({ id: r.id, name: r.name, countPerService: r.count })),
    rules: { noSameDay: true, varyService: true, maxFrequencyPerMonth: null },
    personPool: Object.fromEntries(opts.roles.map(r => [String(r.id), opts.pools.get(r.id)!])),
  };
  const { rows } = await client.query(
    `INSERT INTO schedules (title, start_date, end_date, config, status, created_by, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $7) RETURNING id`,
    [opts.title, iso(opts.start), iso(end), JSON.stringify(config), opts.status, ids.users[ACCOUNT_INDEX.secretar], addDays(opts.start, -10)]
  );
  const scheduleId: number = rows[0].id;

  const everyone = [...new Set(opts.roles.flatMap(r => opts.pools.get(r.id)!))];
  const { rows: off } = await client.query(
    `SELECT member_id, unavailable_date::text AS d, service_label FROM member_unavailabilities
     WHERE member_id = ANY($1) AND unavailable_date BETWEEN $2 AND $3`,
    [everyone, iso(opts.start), iso(end)]
  );
  const blocked = (m: number, d: string, svc: string): boolean =>
    off.some(o => o.member_id === m && o.d === d && (o.service_label === null || o.service_label === svc));

  const load = new Map<number, number>();
  let count = 0;
  for (let day = 0; day < opts.weeks * 7; day++) {
    const date = addDays(opts.start, day);
    const plan = opts.days.find(p => p.dayOfWeek === date.getDay());
    if (!plan) continue;
    const dateStr = iso(date);
    const usedToday = new Set<number>();
    for (const service of plan.services) {
      for (const role of opts.roles) {
        for (let order = 0; order < role.count; order++) {
          const candidates = opts.pools.get(role.id)!.filter(m => !usedToday.has(m) && !blocked(m, dateStr, service));
          const ranked = rng.shuffle(candidates).sort((a, b) => (load.get(a) ?? 0) - (load.get(b) ?? 0));
          // Sloturile viitoare pot rămâne neocupate, ca interfața să arate și golurile.
          const leaveOpen = date > today && rng.chance(opts.gapChance);
          const member = ranked.length > 0 && !leaveOpen ? ranked[0] : null;
          if (member !== null) {
            usedToday.add(member);
            load.set(member, (load.get(member) ?? 0) + 1);
          }
          await client.query(
            `INSERT INTO schedule_slots (schedule_id, slot_date, service_label, role_type_id, member_id, slot_order)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [scheduleId, dateStr, service, role.id, member, order]
          );
          count++;
        }
      }
    }
  }
  return { id: scheduleId, slots: count };
}

/**
 * Indisponibilități și două programări de slujire (rolurile din `schedule_role_types`):
 * una publicată pe 8 săptămâni în jurul zilei de azi (4 trecute, 4 viitoare) și o ciornă pentru următoarele 4.
 * Publică `ids.schedules`.
 */
export const schedulesModule: SeedModule = {
  name: 'schedules',
  async run(ctx) {
    const { client, rng, today, ids, log } = ctx;
    const { rows: roleRows } = await client.query(
      'SELECT id, name, ministry_role_id, default_count FROM schedule_role_types ORDER BY sort_order, id'
    );
    const roles: RoleType[] = roleRows.map(r => ({ id: r.id, name: r.name, ministryRoleId: r.ministry_role_id, count: r.default_count }));

    const pools = new Map<number, number[]>();
    for (const role of roles) {
      const { rows } = await client.query(
        `SELECT mr.member_id FROM member_ministry_roles mr JOIN members m ON m.id = mr.member_id
         WHERE mr.ministry_role_id = $1 AND m.member_status = 'active' ORDER BY mr.member_id`,
        [role.ministryRoleId]
      );
      pools.set(role.id, rows.map(r => r.member_id));
    }

    // Indisponibilități: aproximativ 18, pe duminicile ferestrei, cu sau fără serviciu precis.
    const sunday = sundayOnOrBefore(today);
    const everyone = [...new Set([...pools.values()].flat())];
    const seen = new Set<string>();
    for (const memberId of rng.shuffle(everyone).slice(0, 18)) {
      const date = iso(addDays(sunday, 7 * rng.int(-3, 7)));
      const label = rng.pick([null, null, 'Dimineata', 'Seara']);
      const key = `${memberId}|${date}|${label ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      await client.query(
        `INSERT INTO member_unavailabilities (member_id, unavailable_date, reason, created_by, service_label) VALUES ($1, $2, $3, $4, $5)`,
        [memberId, date, rng.pick(REASONS), ids.users[ACCOUNT_INDEX.secretar], label]
      );
    }

    const days: DayPlan[] = [{ dayOfWeek: 0, services: ['Dimineata', 'Seara'] }, { dayOfWeek: 3, services: ['Seara'] }];
    const published = await buildSchedule(ctx, {
      title: 'Programare slujire - toamnă', start: addDays(sunday, -28), weeks: 8, days, status: 'published', roles, pools, gapChance: 0.06,
    });
    const draft = await buildSchedule(ctx, {
      title: 'Programare slujire - ciornă', start: addDays(sunday, 28), weeks: 4, days: [days[0]], status: 'draft', roles, pools, gapChance: 0.1,
    });
    ids.schedules = [published.id, draft.id];
    log(`schedules: ${seen.size} indisponibilități, 2 programări (${published.slots + draft.slots} sloturi)`);
  },
};
