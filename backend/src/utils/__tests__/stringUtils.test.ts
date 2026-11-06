import { describe, it, expect } from 'vitest';
import { normalizeForSearch, buildDiacriticRegex } from '../stringUtils';

describe('normalizeForSearch', () => {
    it('removes Romanian diacritics', () => {
        expect(normalizeForSearch('Bilică')).toBe('bilica');
        expect(normalizeForSearch('Năstase')).toBe('nastase');
        expect(normalizeForSearch('Ștefan')).toBe('stefan');
        expect(normalizeForSearch('Țurcanu')).toBe('turcanu');
        expect(normalizeForSearch('Râducu')).toBe('raducu');
        expect(normalizeForSearch('Îmbrățișare')).toBe('imbratisare');
    });

    it('converts to lowercase', () => {
        expect(normalizeForSearch('BILICĂ TEODOR')).toBe('bilica teodor');
        expect(normalizeForSearch('ABC')).toBe('abc');
    });

    it('handles null/undefined/empty', () => {
        expect(normalizeForSearch(null)).toBe('');
        expect(normalizeForSearch(undefined)).toBe('');
        expect(normalizeForSearch('')).toBe('');
    });

    it('preserves non-diacritic characters', () => {
        expect(normalizeForSearch('John Doe')).toBe('john doe');
        expect(normalizeForSearch('test-123')).toBe('test-123');
    });
});

describe('buildDiacriticRegex', () => {
    it('replaces "a" with [aăâ]', () => {
        const regex = buildDiacriticRegex('ana');
        expect(regex).toBe('[aăâ]n[aăâ]');
    });

    it('replaces "i" with [iî]', () => {
        const regex = buildDiacriticRegex('ion');
        expect(regex).toBe('[iî]on');
    });

    it('replaces "s" with [sșş]', () => {
        const regex = buildDiacriticRegex('sasu');
        expect(regex).toBe('[sșş][aăâ][sșş]u');
    });

    it('replaces "t" with [tțţ]', () => {
        const regex = buildDiacriticRegex('tatu');
        expect(regex).toBe('[tțţ][aăâ][tțţ]u');
    });

    it('builds correct regex for "bilica"', () => {
        const regex = buildDiacriticRegex('bilica');
        expect(regex).toBe('b[iî]l[iî]c[aăâ]');
    });

    it('builds correct regex for "Bilică" (input with diacritics)', () => {
        const regex = buildDiacriticRegex('Bilică');
        // normalizeForSearch strips diacritics first, so Bilică -> bilica
        expect(regex).toBe('b[iî]l[iî]c[aăâ]');
    });

    it('builds correct regex for "Nastase"', () => {
        const regex = buildDiacriticRegex('Nastase');
        expect(regex).toBe('n[aăâ][sșş][tțţ][aăâ][sșş]e');
    });

    it('builds correct regex for "Stefan"', () => {
        const regex = buildDiacriticRegex('Stefan');
        expect(regex).toBe('[sșş][tțţ]ef[aăâ]n');
    });

    it('builds correct regex for "Turcanu"', () => {
        const regex = buildDiacriticRegex('Turcanu');
        expect(regex).toBe('[tțţ]urc[aăâ]nu');
    });

    it('matches diacritic variants in a Postgres-like regex test', () => {
        const regex = buildDiacriticRegex('bilica');
        const pgRegex = new RegExp(regex, 'i'); // ~* is case-insensitive

        expect(pgRegex.test('Bilică Teodor')).toBe(true);
        expect(pgRegex.test('Bilica Teodor')).toBe(true);
        expect(pgRegex.test('BILICĂ TEODOR')).toBe(true);
        expect(pgRegex.test('bilică teodor')).toBe(true);
        expect(pgRegex.test('Ion Florescu')).toBe(false);
    });

    it('matches Năstase variants', () => {
        const regex = buildDiacriticRegex('nastase');
        const pgRegex = new RegExp(regex, 'i');

        expect(pgRegex.test('Năstase Ion')).toBe(true);
        expect(pgRegex.test('Nastase Ion')).toBe(true);
        expect(pgRegex.test('NĂSTASE')).toBe(true);
    });

    it('matches Ștefan variants', () => {
        const regex = buildDiacriticRegex('stefan');
        const pgRegex = new RegExp(regex, 'i');

        expect(pgRegex.test('Ștefan')).toBe(true);
        expect(pgRegex.test('Stefan')).toBe(true);
        expect(pgRegex.test('ȘTEFAN')).toBe(true);
    });

    it('escapes regex special characters in input', () => {
        const regex = buildDiacriticRegex('test.name');
        expect(regex).toContain('\\.');
    });

    it('handles empty/null input', () => {
        expect(buildDiacriticRegex('')).toBe('');
        expect(buildDiacriticRegex(null as any)).toBe('');
    });
});
