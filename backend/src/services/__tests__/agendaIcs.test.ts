import { describe, expect, it } from 'vitest';
import { buildIcsFeed } from '../agendaIcs';

const BASE = { id: 7, location: null, notes: null, updatedAt: new Date('2026-10-01T10:00:00Z'), endTime: null };

describe('buildIcsFeed', () => {
  it('writes a timed event in UTC with a one-hour default length', () => {
    const ics = buildIcsFeed([{ ...BASE, title: 'Nuntă Popescu', eventDate: '2026-11-14', startTime: '15:00' }]);
    expect(ics).toContain('UID:agenda-7@chapp');
    expect(ics).toContain('DTSTART:20261114T130000Z');
    expect(ics).toContain('DTEND:20261114T140000Z');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('writes a whole-day event as dates and escapes text', () => {
    const ics = buildIcsFeed([{ ...BASE, title: 'Conferință, ziua 1; sala A', eventDate: '2026-12-31', startTime: null,
      notes: 'rândul 1\nrândul 2' }]);
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231');
    expect(ics).toContain('DTEND;VALUE=DATE:20270101');
    expect(ics).toContain('SUMMARY:Conferință\\, ziua 1\\; sala A');
    expect(ics).toContain('DESCRIPTION:rândul 1\\nrândul 2');
  });

  it('folds long lines at 75 bytes', () => {
    const ics = buildIcsFeed([{ ...BASE, title: 'ă'.repeat(80), eventDate: '2026-11-14', startTime: null }]);
    for (const line of ics.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
  });
});
