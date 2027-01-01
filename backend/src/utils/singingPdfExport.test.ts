import { expect, it } from 'vitest';
import { generateScheduleHtml } from './singingPdfExport';
import type { Role } from './singingTeams';

const render = (roles: Role[], organ = true) => generateScheduleHtml({
  id: 1, title: 'Test', status: 'draft', updated_at: new Date(), start_date: '2027-01-03', end_date: '2027-01-03',
  slots: [{ id: 1, slot_date: '2027-01-03', service_label: 'Seara' }],
  config: { teamPlan: { start: '2027-01-03', end: '2027-01-03', lead: 1, backup: 1, organ, exceptions: [], days: [] } },
  assignments: roles.map((team_role, position) => ({
    slot_id: 1, member_id: position + 1, position, team_role, member_name: ['Zoe', 'Ana', 'Dan & Co'][position],
  })),
});

it('renders identical PDF and image source regardless of vocal parts or seat order', async () => {
  const html = await render(['lead', 'backup', 'organLead']);
  expect(html).toBe(await render(['backup', 'lead', 'organBackup']));
  expect(html).not.toMatch(/principal|fundal|lead|backup/i);
  expect(html.indexOf('Ana')).toBeLessThan(html.indexOf('Zoe'));
  expect(html).toContain('<strong>Acompaniament și voce</strong><br>Dan &amp; Co');
  expect(html.match(/Dan &amp; Co/g)).toHaveLength(1);
});

it('distinguishes an assigned accompanist, a vacancy and a vocal-only service', async () => {
  expect(await render(['lead', 'backup', 'organ'])).toContain('<strong>Acompaniament</strong><br>Dan &amp; Co');
  expect(await render(['lead', 'backup'])).toContain('<strong>Acompaniament</strong><br>Loc liber');
  expect(await render(['lead', 'backup'], false)).not.toContain('Acompaniament');
});
