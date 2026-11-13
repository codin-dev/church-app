import { describe, expect, it } from 'vitest';
import { csvCell, neutralizeFormula, neutralizeRecords, toCsv } from '../csvCell';

describe('neutralizeFormula', () => {
  it.each([
    ['=HYPERLINK("https://example.com/x","Click")', `'=HYPERLINK("https://example.com/x","Click")`],
    ['+cmd|" /C calc"!A0', `'+cmd|" /C calc"!A0`],
    ['-2+3+cmd', `'-2+3+cmd`],
    ['@SUM(A1:A2)', `'@SUM(A1:A2)`],
    ['\t=1+1', `'\t=1+1`],
    ['\r=1+1', `'\r=1+1`],
  ])('puts a quote mark before formula text %j', (input, expected) => {
    expect(neutralizeFormula(input)).toBe(expected);
  });

  it.each(['Strada Florilor', '0722 000 000', '+40 722 000 000', '-12.5', '(+40) 722', 'a=b'])(
    'leaves ordinary text and plain numbers unchanged: %j',
    (input) => {
      expect(neutralizeFormula(input)).toBe(input);
    }
  );

  it('turns null and undefined into an empty cell and numbers into text', () => {
    expect(neutralizeFormula(null)).toBe('');
    expect(neutralizeFormula(undefined)).toBe('');
    expect(neutralizeFormula(-5)).toBe('-5');
    expect(neutralizeFormula(42)).toBe('42');
  });
});

describe('csvCell and toCsv', () => {
  it('doubles inner quotes so a value cannot close its cell', () => {
    expect(csvCell('Cântarea "Nouă"')).toBe('"Cântarea ""Nouă"""');
    expect(csvCell('a","=1+1')).toBe('"a"",""=1+1"');
  });

  it('builds rows with CRLF and formula-safe cells', () => {
    expect(toCsv([['Nume', 'Adresă'], ['Ana Pop', '=1+1']])).toBe('"Nume","Adresă"\r\n"Ana Pop","\'=1+1"');
  });

  it('neutralizeRecords keeps the keys and makes every value safe', () => {
    expect(neutralizeRecords([{ name: 'Ion', street: '=1+1', floor: 2, note: null }])).toEqual([
      { name: 'Ion', street: "'=1+1", floor: '2', note: '' },
    ]);
  });
});
