import { describe, it, expect } from 'vitest';
import { Rng } from '../rng';
import { SEED_VALUE } from '../context';
import { ageOn } from '../dates';
import { buildPopulation, TOTAL_MEMBERS, FAMILY_COUNT } from '../population';

const TODAY = new Date(2026, 9, 16);
const build = () => buildPopulation(new Rng(SEED_VALUE), TODAY);

describe('buildPopulation', () => {
  it('produce 150 de membri și 45 de familii', () => {
    const { members, families } = build();
    expect(members).toHaveLength(TOTAL_MEMBERS);
    expect(families).toHaveLength(FAMILY_COUNT);
  });

  it('este determinist', () => {
    const names = (p: ReturnType<typeof build>) => p.members.map(m => `${m.firstName} ${m.lastName}`);
    expect(names(build())).toEqual(names(build()));
  });

  it('are 10 foști membri, ~70% botezați, vârste 0-90 și emailuri doar @local.test', () => {
    const { members } = build();
    const active = members.filter(m => m.status === 'active');
    expect(members.length - active.length).toBe(10);
    const baptised = active.filter(m => m.baptismDate).length / active.length;
    expect(baptised).toBeGreaterThan(0.6);
    expect(baptised).toBeLessThan(0.8);
    for (const m of members) {
      const age = ageOn(m.birthDate, TODAY);
      expect(age).toBeGreaterThanOrEqual(0);
      expect(age).toBeLessThanOrEqual(95);
      if (m.email) expect(m.email).toMatch(/@local\.test$/);
    }
  });

  it('copiii sub 14 ani nu sunt botezați', () => {
    const { members } = build();
    for (const m of members.filter(x => x.kind === 'child')) {
      if (ageOn(m.birthDate, TODAY) < 14) expect(m.baptismDate).toBeNull();
    }
  });
});
