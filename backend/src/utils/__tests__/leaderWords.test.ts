import { describe, expect, it } from 'vitest';
import { DEFAULT_LEADER_WORDS, leaderWords, resolveLeaderTerms, upperFirst, withMain } from '../leaderWords';

describe('leaderWords', () => {
  it('reads as the application always did with the default title', () => {
    expect(DEFAULT_LEADER_WORDS).toEqual({
      title: 'Pastor', lower: 'pastor', plural: 'Pastori', pluralLower: 'pastori',
      the: 'pastorul', thePlural: 'pastorii', ofThe: 'pastorului', ofThePlural: 'pastorilor',
    });
  });

  it('derives the definite forms of another title', () => {
    expect(leaderWords('Preot', 'Preoți')).toMatchObject({ the: 'preotul', thePlural: 'preoții', ofThe: 'preotului', ofThePlural: 'preoților' });
    expect(leaderWords('Părinte', 'Părinți')).toMatchObject({ the: 'părintele', ofThe: 'părintelui' });
  });

  it('inflects only the first word of a title with several', () => {
    expect(leaderWords('Pastor principal', 'Pastori principali')).toMatchObject({
      the: 'pastorul principal', ofThe: 'pastorului principal', thePlural: 'pastorii principali', ofThePlural: 'pastorilor principali', lower: 'pastor principal',
    });
    expect(leaderWords('Preot paroh', 'Preoți parohi')).toMatchObject({ the: 'preotul paroh', thePlural: 'preoții parohi' });
    expect(withMain('pastorul')).toBe('pastorul principal');
    expect(withMain('pastorul principal')).toBe('pastorul principal');
  });

  it('reads a half-set pair as the default for both', () => {
    expect(leaderWords('Preot', '')).toEqual(DEFAULT_LEADER_WORDS);
    expect(resolveLeaderTerms('', 'Preoți')).toEqual({ title: 'Pastor', plural: 'Pastori' });
    expect(resolveLeaderTerms(' Preot ', ' Preoți ')).toEqual({ title: 'Preot', plural: 'Preoți' });
  });

  it('falls back to the defaults for blank terms', () => {
    expect(leaderWords(' ', '')).toEqual(DEFAULT_LEADER_WORDS);
    expect(upperFirst('pastorul')).toBe('Pastorul');
  });
});
