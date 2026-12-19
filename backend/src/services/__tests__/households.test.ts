import { describe, expect, it } from 'vitest';
import { groupLocations, type Resident } from '../households';

function resident(id: number, patch: Partial<Resident> = {}): Resident {
  return { id, address_city: 'Test', address_street: 'Strada Exemplu', address_street_no: '1',
    address_block_no: null, address_stairway: null, address_floor: null, address_appartment_no: null,
    latitude: 45, longitude: 25, ...patch };
}

describe('households at mapped points', () => {
  it('counts shared homes once and separates different street numbers on the same pin', () => {
    const [point] = groupLocations([resident(1), resident(2, { address_street: ' str. EXEmplu ' }),
      resident(3, { address_street_no: '2' })]);
    expect(point.units.map(u => u.residents.length)).toEqual([2, 1]);
    expect(point.units.some(u => u.uncertain)).toBe(false);
  });

  it('distinguishes apartment, staircase and block, keeping unknown units separate', () => {
    const unit = { address_block_no: 'A', address_stairway: '1', address_appartment_no: 4 };
    const [point] = groupLocations([resident(1, unit), resident(2, unit),
      resident(3, { ...unit, address_block_no: 'B' }), resident(4, { ...unit, address_stairway: '2' }),
      resident(5, { ...unit, address_appartment_no: 5 }), resident(6), resident(7)]);
    expect(point.units.map(u => u.residents.length)).toEqual([2, 1, 1, 1, 1, 1]);
    expect(point.units.filter(u => u.uncertain)).toHaveLength(2);
  });

  it('never infers cohabitation from a missing street number, conflicting floors or different pins', () => {
    const points = groupLocations([resident(1, { address_street_no: null }), resident(2, { address_street_no: null }),
      resident(3, { address_floor: 0, address_appartment_no: 3 }),
      resident(4, { address_floor: 1, address_appartment_no: 3 }),
      resident(5, { address_street_no: '7' }), resident(6, { address_street_no: '7', latitude: 45.1 })]);
    expect(points).toHaveLength(2);
    expect(points.flatMap(p => p.units).every(u => u.uncertain && u.residents.length === 1)).toBe(true);
  });
});
