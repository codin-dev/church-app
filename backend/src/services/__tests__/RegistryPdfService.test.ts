import { describe, it, expect, vi } from 'vitest';

vi.mock('../../utils/pdfGenerator', () => ({ pdfGenerator: {} }));
vi.mock('../SettingsService', () => ({ SettingsService: class {} }));
vi.mock('../RegistryService', () => ({ RegistryService: class {} }));

import { earlierNumbersNote, notesFor } from '../RegistryPdfService';
import type { RegistryEntryDto } from '../../types/registry';

const entry = (over: Partial<RegistryEntryDto>) => ({
  direction: 'out', cancelledAt: null, cancelReason: null, linkedNumber: null, resolvedByNumber: null, ...over,
}) as RegistryEntryDto;

describe('notesFor', () => {
  it('prefixes the cancel reason with "Anulat"', () => {
    expect(notesFor(entry({ cancelledAt: '2026-10-01', cancelReason: 'greșeală' }))).toBe('Anulat: greșeală');
  });

  it('returns just "Anulat" when there is no reason', () => {
    expect(notesFor(entry({ cancelledAt: '2026-10-01' }))).toBe('Anulat');
  });

  it('points a resolving row at the number it answers', () => {
    expect(notesFor(entry({ linkedNumber: 12 }))).toBe('la nr. 12');
  });

  it('is empty for a plain row', () => {
    expect(notesFor(entry({}))).toBe('');
  });
});

describe('notesFor on incoming rows', () => {
  it('names the number that resolved the request', () => {
    expect(notesFor(entry({ direction: 'in', resolvedByNumber: 13 }))).toBe('rezolvată prin nr. 13');
  });

  it('prefers the cancel reason', () => {
    expect(notesFor(entry({ direction: 'in', resolvedByNumber: 13, cancelledAt: 'x', cancelReason: 'dublură' })))
      .toBe('Anulat: dublură');
  });
});

describe('earlierNumbersNote', () => {
  it('explains the numbers below the start', () => {
    expect(earlierNumbersNote(148)).toBe('Numerele mai mici de 148 au fost date înainte de registru.');
  });

  it('is absent when the year starts at 1', () => {
    expect(earlierNumbersNote(1)).toBeNull();
  });
});
