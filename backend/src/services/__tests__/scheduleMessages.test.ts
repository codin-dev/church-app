import { describe, expect, it } from 'vitest';
import { emailFor, pushFor, smsFor } from '../scheduleMessages';
import { MyScheduleEntry } from '../mySchedules';

const e = (date: string, role = 'Predică', service = 'Dimineata'): MyScheduleEntry => ({ date, service, kind: 'preaching', role, roleKey: role });
const added = (...entries: MyScheduleEntry[]) => ({ memberId: 7, added: entries, removed: [] });

describe('emailFor', () => {
  it('names the schedule kind on a first publish and lists only the person\'s dates', () => {
    const { subject, text } = emailFor('preaching', added(e('2026-12-06'), e('2026-12-20', 'Îndemn')), true);
    expect(subject).toBe('Programare: Predică și Îndemn');
    expect(text).toContain('Ați fost programat:\n- Predică, duminică, 6 decembrie (Dimineata)\n- Îndemn, duminică, 20 decembrie (Dimineata)');
    expect(text).not.toContain('Nu mai sunteți programat');
  });

  it('shows both sides of a change', () => {
    const old = { ...e('2026-12-06'), kind: 'singing' as const, roleKey: 'team:lead', role: 'Cântări – Voce principală' };
    const change = { memberId: 7, added: [{ ...old, date: '2026-12-13' }], removed: [old] };
    const { subject, text } = emailFor('singing', change, false);
    expect(pushFor('singing', change, false).body).not.toContain('principală');
    expect(smsFor([change])).not.toContain('principala');
    expect(subject).toBe('Modificare în programare');
    expect(text).toContain('Ați fost programat:\n- Cântări – Voce, duminică, 13 decembrie (Dimineata)');
    expect(text).toContain('Nu mai sunteți programat:\n- Cântări – Voce, duminică, 6 decembrie (Dimineata)');
  });
});

describe('pushFor', () => {
  it('keeps three lines and counts the rest', () => {
    const message = pushFor('preaching', added(e('2026-12-06'), e('2026-12-13'), e('2026-12-20'), e('2026-12-27'), e('2027-01-03')), true);
    expect(message.title).toBe('Ați fost programat să slujiți');
    expect(message.body.split('\n')).toHaveLength(4);
    expect(message.body).toContain('…și încă 2');
    expect(message.url).toBe('/dashboard');
  });

  it('uses the change title and marks removals', () => {
    const message = pushFor('preaching', { memberId: 7, added: [], removed: [e('2026-12-06')] }, false);
    expect(message.title).toBe('S-a schimbat programarea dumneavoastră');
    expect(message.body).toBe('Anulat: Predică – duminică, 6 decembrie (Dimineata)');
  });
});

describe('smsFor', () => {
  it('fits one plain-ASCII SMS even for many dates and long names', () => {
    const many = Array.from({ length: 10 }, (_, i) => e(`2026-12-${String(i + 10).padStart(2, '0')}`, 'Cântări – Rol cu un nume foarte foarte lung de tot'));
    const text = smsFor([added(...many), { memberId: 7, added: [], removed: [e('2026-12-06')] }]);
    expect(text.length).toBeLessThanOrEqual(160);
    expect(/^[\x20-\x7E]*$/.test(text)).toBe(true);
  });

  it('gives the first date and how many more', () => {
    expect(smsFor([added(e('2026-12-06'), e('2026-12-13'), e('2026-12-20'))]))
      .toBe('Programare: Predica, duminica 6 dec., Dimineata (+2 date). Detalii in aplicatie.');
  });

  it('says plainly when a date was taken away', () => {
    expect(smsFor([{ memberId: 7, added: [], removed: [e('2026-12-06')] }]))
      .toBe('Nu mai sunteti programat: Predica, duminica 6 dec., Dimineata. Detalii in aplicatie.');
  });

  it('cancels a date that was added and taken away again within the grouping window', () => {
    expect(smsFor([added(e('2026-12-06')), { memberId: 7, added: [], removed: [e('2026-12-06')] }])).toBe('');
    expect(smsFor([added(e('2026-12-06'), e('2026-12-13')), { memberId: 7, added: [], removed: [e('2026-12-06')] }]))
      .toBe('Programare: Predica, duminica 13 dec., Dimineata. Detalii in aplicatie.');
  });

  it('says the schedule changed when there are both', () => {
    expect(smsFor([{ memberId: 7, added: [e('2026-12-13')], removed: [e('2026-12-06')] }]))
      .toBe('Programarea s-a schimbat: Predica, duminica 13 dec., Dimineata. Detalii in aplicatie.');
  });
});
