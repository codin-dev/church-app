import { describe, expect, it } from 'vitest';
import { sortEntries, toSingingEntries } from '../mySchedules';

const base = {
  slot_id: 1, slot_date: '2026-12-06', service_label: 'Dimineata', group_name: 'Trupa A',
  via: 'group' as const, is_floating: false, service_restriction: null, overridden: false,
};

describe('toSingingEntries', () => {
  it('keeps a regular group member', () => {
    expect(toSingingEntries([base])).toEqual([{ date: '2026-12-06', service: 'Dimineata', kind: 'singing', role: 'Cântări – Trupa A' }]);
  });

  it('drops the other service for a floating singer with a restriction', () => {
    expect(toSingingEntries([{ ...base, service_label: 'Seara', is_floating: true, service_restriction: 'Dimineata' }])).toEqual([]);
  });

  it('keeps the restricted service itself', () => {
    expect(toSingingEntries([{ ...base, is_floating: true, service_restriction: 'Dimineata' }])).toHaveLength(1);
  });

  it('drops a member replaced or removed by an override', () => {
    expect(toSingingEntries([{ ...base, overridden: true }])).toEqual([]);
  });

  it('keeps a replacement and an extra', () => {
    expect(toSingingEntries([{ ...base, via: 'replacement' }, { ...base, slot_id: 2, via: 'extra' }])).toHaveLength(2);
  });

  it('lists a slot once when the member is both in the group and an extra', () => {
    expect(toSingingEntries([base, { ...base, via: 'extra' }])).toHaveLength(1);
  });
});

describe('sortEntries', () => {
  it('sorts by date, then service', () => {
    const e = (date: string, service: string) => ({ date, service, kind: 'preaching' as const, role: 'Predică' });
    expect(sortEntries([e('2026-12-13', 'Dimineata'), e('2026-12-06', 'Seara'), e('2026-12-06', 'Dimineata')]))
      .toEqual([e('2026-12-06', 'Dimineata'), e('2026-12-06', 'Seara'), e('2026-12-13', 'Dimineata')]);
  });
});
