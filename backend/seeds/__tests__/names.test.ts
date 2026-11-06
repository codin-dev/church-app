import { describe, it, expect } from 'vitest';
import { Rng } from '../rng';
import {
  MALE_FIRST,
  FEMALE_FIRST,
  SURNAMES,
  fakePerson,
  fakePhone,
  fakeEmail,
} from '../names';

describe('names', () => {
  it('listele au cel puțin 40 de intrări', () => {
    expect(MALE_FIRST.length).toBeGreaterThanOrEqual(40);
    expect(FEMALE_FIRST.length).toBeGreaterThanOrEqual(40);
    expect(SURNAMES.length).toBeGreaterThanOrEqual(40);
  });

  it('nicio intrare nu conține sedilă (ş sau ţ)', () => {
    for (const n of [...MALE_FIRST, ...FEMALE_FIRST, ...SURNAMES]) {
      expect(n).not.toMatch(/[şţŞŢ]/);
    }
  });

  it('listele conțin diacritice cu virgulă', () => {
    const all = [...MALE_FIRST, ...FEMALE_FIRST, ...SURNAMES].join('');
    expect(all).toMatch(/[șțȘȚ]/);
  });

  it('fakeEmail elimină diacriticele și folosește @local.test', () => {
    expect(fakeEmail('Ștefan', 'Țăranu', 3)).toBe('stefan.taranu3@local.test');
  });

  it('fakePerson este determinist și coerent', () => {
    const a = fakePerson(new Rng(11), 'male');
    const b = fakePerson(new Rng(11), 'male');
    expect(a).toEqual(b);
    expect(a.fullName).toBe(`${a.firstName} ${a.lastName}`);
    expect(MALE_FIRST).toContain(a.firstName);
  });

  it('fakePhone are formatul 07xx xxx xxx', () => {
    const rng = new Rng(9);
    for (let i = 0; i < 50; i++) {
      expect(fakePhone(rng)).toMatch(/^07\d\d \d{3} \d{3}$/);
    }
  });
});
