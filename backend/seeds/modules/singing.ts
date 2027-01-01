import type { SeedModule } from '../context';
import { addDays, iso, sundayOnOrBefore } from '../dates';
import { ACCOUNT_INDEX } from '../accounts';

export const singingModule: SeedModule = {
  name: 'singing',
  async run({ client, today, ids, log }) {
    const { rows } = await client.query(
      `SELECT m.id FROM members m WHERE m.member_status='active' AND NOT m.deleted
       ORDER BY EXISTS (SELECT 1 FROM users u WHERE u.member_id=m.id AND u.email='cantaret@local.test') DESC, m.id LIMIT 12`);
    for (const [i, member] of rows.entries()) {
      await client.query('INSERT INTO singers(member_id,lead,backup,organ) VALUES ($1,$2,$3,$4)',
        [member.id, i < 6, i >= 6, i >= 4 && i < 6]);
    }
    const start = addDays(sundayOnOrBefore(today), -28);
    const end = addDays(start, 55);
    const teamPlan = { start: iso(start), end: iso(end), days: [{ dayOfWeek: 0, services: ['Dimineata', 'Seara'] }],
      lead: 2, backup: 2, organ: true, organLead: true, exceptions: [], organists: rows.slice(4, 6).map(m => m.id) };
    const { rows: schedules } = await client.query(
      `INSERT INTO singing_schedules (title,start_date,end_date,config,status,created_by)
       VALUES ('Programare cântări',$1,$2,$3,'published',$4) RETURNING id`,
      [teamPlan.start, teamPlan.end, { teamPlan }, ids.users[ACCOUNT_INDEX.secretar]]);
    const schedule = schedules[0].id;
    for (let i = 0; i < 16; i++) {
      const date = iso(addDays(start, 7 * Math.floor(i / 2)));
      const service = teamPlan.days[0].services[i % 2];
      const slot = (await client.query(
        'INSERT INTO singing_slots(schedule_id,slot_date,service_label) VALUES ($1,$2,$3) RETURNING id',
        [schedule, date, service])).rows[0].id;
      for (const j of [2*(i%2), 2*(i%2)+1, 6+2*(i%3), 7+2*(i%3), 4+i%2]) {
        if (rows[j]) await client.query('INSERT INTO singing_assignments(slot_id,member_id,team_role) VALUES ($1,$2,$3)',
          [slot, rows[j].id, j < 4 ? 'lead' : j < 6 ? 'organLead' : 'backup']);
      }
      if (i === 0 && rows[3]) await client.query(
        'INSERT INTO member_unavailabilities(member_id,unavailable_date,service_label,created_by) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
        [rows[3].id, date, service, ids.users[ACCOUNT_INDEX.secretar]]);
    }
    ids.singingSchedules = [schedule];
    log(`Singers: ${rows.length}`);
  },
};
