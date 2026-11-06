import type { SeedModule } from '../context';
import { addDays, iso } from '../dates';
import { ACCOUNT_INDEX } from '../accounts';
import { fakePerson } from '../names';

type EventType = 'baptism' | 'blessing' | 'wedding' | 'ordination' | 'funeral';

// 17 evenimente trecute (2/3) și 8 viitoare (1/3). Înmormântările sunt doar în trecut.
const PAST: EventType[] = ['baptism', 'baptism', 'baptism', 'baptism', 'blessing', 'blessing', 'blessing', 'blessing',
  'wedding', 'wedding', 'wedding', 'ordination', 'ordination', 'funeral', 'funeral', 'funeral', 'funeral'];
const FUTURE: EventType[] = ['baptism', 'baptism', 'baptism', 'wedding', 'wedding', 'wedding', 'blessing', 'ordination'];
const DESCRIPTIONS: Record<EventType, string> = {
  baptism: 'Serviciu de botez în apă',
  blessing: 'Binecuvântarea unui copil',
  wedding: 'Cununie religioasă',
  ordination: 'Ordinare în slujire',
  funeral: 'Serviciu de înmormântare',
};

/** Registrul de evenimente (botezuri, binecuvântări, nunți, ordinări, înmormântări), cu nume din membrii fictivi. */
export const eventsModule: SeedModule = {
  name: 'events',
  async run({ client, rng, today, ids, log }) {
    const adminUser = ids.users[ACCOUNT_INDEX.admin];
    const { rows: people } = await client.query(
      `SELECT id, full_name, gender, member_status, church_position FROM members ORDER BY id`
    );
    const active = people.filter(p => p.member_status === 'active');
    const men: string[] = active.filter(p => p.gender === 'M').map(p => p.full_name);
    const women: string[] = active.filter(p => p.gender === 'F').map(p => p.full_name);
    const deceased: string[] = people.filter(p => p.member_status === 'deceased').map(p => p.full_name);
    const ministers: string[] = active.filter(p => p.church_position).map(p => `${p.church_position} ${p.full_name}`);

    const plan: { type: EventType; date: Date }[] = [
      ...PAST.map(type => ({ type, date: addDays(today, -rng.int(20, 1000)) })),
      ...FUTURE.map(type => ({ type, date: addDays(today, rng.int(7, 150)) })),
    ];
    plan.sort((a, b) => a.date.getTime() - b.date.getTime());

    let funerals = 0;
    for (const { type, date } of plan) {
      const cols: Record<string, string | number | null> = {};
      if (type === 'baptism') {
        const count = rng.int(2, 6);
        cols.baptism_names = Array.from({ length: count }, () => rng.pick(rng.chance(0.5) ? men : women)).join(', ');
        cols.baptism_count = count;
      } else if (type === 'blessing') {
        const father = rng.pick(men);
        cols.blessing_parents_names = `${father} și ${rng.pick(women)}`;
        cols.blessing_child_name = fakePerson(rng, rng.chance(0.5) ? 'male' : 'female').fullName;
        cols.blessing_child_birthdate = iso(addDays(date, -rng.int(30, 300)));
      } else if (type === 'wedding') {
        cols.wedding_groom_name = rng.pick(men);
        cols.wedding_bride_name = rng.pick(women);
      } else if (type === 'ordination') {
        cols.ordination_person_name = rng.pick(men);
        cols.ordination_role = rng.pick(['diacon', 'prezbiter']);
      } else {
        cols.funeral_deceased_name = deceased[funerals] ?? fakePerson(rng, rng.chance(0.5) ? 'male' : 'female').fullName;
        funerals++;
      }
      const officiating = rng.shuffle(ministers).slice(0, rng.int(1, 3)).join(', ');
      const names = ['event_type', 'event_date', 'description', 'officiating_ministers', 'created_by', ...Object.keys(cols)];
      const values = [type, iso(date), DESCRIPTIONS[type], officiating, adminUser, ...Object.values(cols)];
      await client.query(
        `INSERT INTO events (${names.join(', ')}) VALUES (${values.map((_, i) => `$${i + 1}`).join(', ')})`,
        values
      );
    }
    const { rows } = await client.query('SELECT id FROM events ORDER BY id');
    ids.events = rows.map(r => r.id);
    log(`events: ${plan.length} evenimente (${PAST.length} trecute, ${FUTURE.length} viitoare)`);
  },
};
