import type { SeedModule } from '../context';
import { addDays, iso } from '../dates';
import { ACCOUNT_INDEX } from '../accounts';

type Category = 'wedding' | 'funeral' | 'baptism' | 'blessing' | 'visit' | 'meeting' | 'service' | 'other';

// [days from today, hour, title, type, place] — a few in the past, the rest in the coming weeks
const PLAN: [number, string | null, string, Category, string | null][] = [
  [-12, '18:00', 'Ședința comitetului', 'meeting', 'Sala mică'],
  [-3, '11:00', 'Vizită la familia Ionescu', 'visit', 'Localitatea Exemplu'],
  [0, '19:00', 'Repetiție cor pentru nuntă', 'service', 'Biserică'],
  [1, '15:00', 'Consiliere înainte de nuntă', 'meeting', 'Biroul pastoral'],
  [3, null, 'Conferința pastorilor din regiune', 'other', 'Localitatea Exemplu'],
  [5, '16:00', 'Nuntă Popescu', 'wedding', 'Biserică'],
  [9, '10:00', 'Vizite la bolnavi', 'visit', 'Spitalul Județean'],
  [14, '10:00', 'Botez nou-convertiți', 'baptism', 'Biserică'],
  [21, '11:30', 'Binecuvântare copil familia Radu', 'blessing', null],
  [35, '18:00', 'Ședință cu slujitorii', 'meeting', 'Sala mică'],
];

/** The pastors' agenda: fictitious events, relative to the day of the run. */
export const agendaModule: SeedModule = {
  name: 'agenda',
  async run({ client, today, ids, log }) {
    const pastorUser = ids.users[ACCOUNT_INDEX.pastor];
    for (const [offset, time, title, category, location] of PLAN) {
      await client.query(
        `INSERT INTO agenda_events (title, category, event_date, start_time, location, responsible_user_id,
           reminder_sent_at, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $7 THEN NOW() END, $6, $6)`,
        [title, category, iso(addDays(today, offset)), time, location, pastorUser, offset <= 1]
      );
    }
    await client.query(`INSERT INTO agenda_feed_tokens (user_id, token) VALUES ($1, $2)`, [pastorUser, 'a'.repeat(48)]);
    log(`agenda: ${PLAN.length} evenimente, link de calendar pentru pastor`);
  },
};
