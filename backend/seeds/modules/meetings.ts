import type { SeedModule } from '../context';
import { addDays } from '../dates';
import { ACCOUNT_INDEX } from '../accounts';

interface Topic { subject: string; content: string }

const TOPICS: Topic[] = [
  { subject: 'Minuta întâlnirii anterioare', content: '<p>S-a citit și s-a aprobat procesul-verbal al ședinței anterioare.</p>' },
  { subject: 'Buget', content: '<p>S-a prezentat situația veniturilor și cheltuielilor.</p><ul><li>Veniturile sunt în linie cu planul.</li><li>Cheltuielile se mențin în buget.</li></ul>' },
  { subject: 'Clădirea nouă', content: '<p>S-a discutat stadiul lucrărilor și etapele următoare. Se vor cere oferte pentru încălzire.</p>' },
  { subject: 'Tabăra de vară', content: '<p>Se stabilesc data, locul și echipa de organizare pentru tabără.</p>' },
  { subject: 'Programul serviciilor', content: '<p>S-a revăzut programul serviciilor de duminică și al celor din timpul săptămânii.</p>' },
  { subject: 'Primiri de membri', content: '<p>Au fost prezentate cererile de înscriere și de botez primite.</p>' },
  { subject: 'Diverse', content: '<p>Propuneri și anunțuri de interes general.</p>' },
];

interface MeetingPlan { type: 'committee' | 'general_assembly' | 'other'; daysAgo: number; custom?: string; location: string; draft?: boolean }

const PLANS: MeetingPlan[] = [
  { type: 'general_assembly', daysAgo: 300, location: 'Sala mare' },
  { type: 'committee', daysAgo: 240, location: 'Sala de ședințe' },
  { type: 'committee', daysAgo: 170, location: 'Sala de ședințe' },
  { type: 'other', daysAgo: 100, location: 'Online', custom: 'Planificare tabără' },
  { type: 'general_assembly', daysAgo: 45, location: 'Sala mare' },
  { type: 'committee', daysAgo: 3, location: 'Sala de ședințe', draft: true },
];

/** Șase procese-verbale (cinci aprobate, unul ciornă) cu participanți și subiecte. Actualizează contorul din `church_settings`. */
export const meetingsModule: SeedModule = {
  name: 'meetings',
  async run({ client, rng, today, ids, log }) {
    const adminUser = ids.users[ACCOUNT_INDEX.admin];
    const pastorId = ids.testAccountMembers[ACCOUNT_INDEX.pastor];
    const secretaryId = ids.committeeMembers[2];
    const activeCommittee = ids.committees[ids.committees.length - 1];
    const { rows: adults } = await client.query(
      `SELECT id FROM members WHERE member_status = 'active' AND is_registered_member = true ORDER BY id`
    );
    const assembly: number[] = rng.shuffle<number>(adults.map(r => r.id)).slice(0, 24);

    const counters = new Map<number, number>();
    let participants = 0;
    let topics = 0;
    for (const plan of PLANS) {
      const date = addDays(today, -plan.daysAgo);
      date.setHours(19, 0, 0, 0);
      const year = date.getFullYear();
      const number = (counters.get(year) ?? 0) + 1;
      counters.set(year, number);
      const committee = plan.type === 'committee';
      const { rows } = await client.query(
        `INSERT INTO meeting_minutes (meeting_number, meeting_date, location, meeting_type, custom_meeting_type, is_regular,
           presided_by_member_id, secretary_member_id, open_issues, status, committee_id, created_by, approved_by, approved_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
        [`PV-${number}/${year}`, date, plan.location, plan.type, plan.custom ?? null, plan.type !== 'other',
          pastorId, committee ? secretaryId : null,
          number > 1 ? '<p>Rămân de finalizat punctele din ședința anterioară.</p>' : null,
          plan.draft ? 'draft' : 'approved', committee ? activeCommittee : null, adminUser,
          plan.draft ? null : adminUser, plan.draft ? null : addDays(date, 2)]
      );
      const meetingId = rows[0].id;

      const attendees = plan.type === 'general_assembly' ? assembly : ids.committeeMembers;
      for (const memberId of attendees) {
        await client.query('INSERT INTO meeting_participants (meeting_id, member_id, present) VALUES ($1, $2, $3)',
          [meetingId, memberId, rng.chance(0.9)]);
        participants++;
      }
      const chosen = [TOPICS[0], ...rng.shuffle(TOPICS.slice(1)).slice(0, rng.int(2, 3))];
      for (const [i, topic] of chosen.entries()) {
        await client.query(
          `INSERT INTO meeting_topics (meeting_id, topic_order, subject, content, responsible_member_id) VALUES ($1, $2, $3, $4, $5)`,
          [meetingId, i + 1, topic.subject, topic.content, i === 0 ? null : rng.pick(ids.committeeMembers)]
        );
        topics++;
      }
    }

    // Contorul de numerotare continuă de la ultimul proces-verbal al anului curent.
    const year = today.getFullYear();
    await client.query(`UPDATE church_settings SET setting_value = $1 WHERE setting_key = 'meeting_minutes_counter'`, [String(counters.get(year) ?? 0)]);
    await client.query(`UPDATE church_settings SET setting_value = $1 WHERE setting_key = 'meeting_minutes_year'`, [String(year)]);
    log(`meetings: ${PLANS.length} procese-verbale, ${participants} participanți, ${topics} subiecte`);
  },
};
