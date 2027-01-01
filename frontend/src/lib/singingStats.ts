import type { TeamView } from './api/singing';

export const roles = {
  lead: 'Voce principală', backup: 'Voce de fundal', organ: 'Acompaniament', organLead: 'Acompaniament și voce principală', organBackup: 'Acompaniament și voce de fundal',
};

type Appearance = { date: string; service: string; role: keyof typeof roles };

export function singingStats(view: TeamView) {
  const rows = view.people.map(person => ({
    id: person.id, name: person.name, skills: person,
    lead: 0, backup: 0, organ: 0, morning: 0, evening: 0, total: 0,
    appearances: [] as Appearance[],
  }));
  const index = new Map(rows.map(row => [row.id, row]));
  for (const { date, service, seats } of view.teams) {
    for (const { member, role } of seats) {
      if (!member) continue;
      const row = index.get(member);
      if (!row) continue;
      row.appearances.push({ date, service, role });
      row.total++;
      if (service === 'Dimineata') row.morning++;
      if (service === 'Seara') row.evening++;
      if (role === 'organLead' || role === 'organBackup') {
        row[role === 'organLead' ? 'lead' : 'backup']++;
        row.organ++;
      } else {
        row[role]++;
      }
    }
  }
  return rows;
}

export type SingingStat = ReturnType<typeof singingStats>[number];
