import { describe, expect, it } from 'vitest';
import { slugify } from '../slug';

describe('slugify', () => {
  it('trims collapsed separators at both edges and at the truncation boundary', () => {
    const many = '-'.repeat(100_000);
    expect(slugify(many + 'A' + many + 'B' + many)).toBe('a-b');
    expect(slugify('a'.repeat(119) + '-b')).toBe('a'.repeat(119));
    expect(slugify(many)).toBe('');
  });
  it('removes diacritics and lowercases', () => {
    expect(slugify('Clădirea nouă a bisericii')).toBe('cladirea-noua-a-bisericii');
  });
  it('trims punctuation and whitespace', () => {
    expect(slugify('  Tabăra 2026!  ')).toBe('tabara-2026');
  });
  it('handles comma-below and cedilla letters', () => {
    expect(slugify('Școală/Țară')).toBe('scoala-tara');
  });
  it('limits length to 120', () => {
    expect(slugify('a'.repeat(300))).toHaveLength(120);
  });
});
