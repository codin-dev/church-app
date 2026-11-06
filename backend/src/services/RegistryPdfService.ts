import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { RegistryService } from './RegistryService';
import { SettingsService } from './SettingsService';
import type { RegistryEntryDto } from '../types/registry';
import { NotFoundError } from '../utils/errors';
import { pdfGenerator } from '../utils/pdfGenerator';

/** yyyy-mm-dd -> dd.MM.yyyy */
const displayDate = (isoDate: string): string => isoDate.split('-').reverse().join('.');

export const notesFor = (entry: RegistryEntryDto): string => {
  if (entry.cancelledAt) return entry.cancelReason ? `Anulat: ${entry.cancelReason}` : 'Anulat';
  if (entry.linkedNumber) return `la nr. ${entry.linkedNumber}`;
  if (entry.direction === 'in' && entry.resolvedByNumber) return `rezolvată prin nr. ${entry.resolvedByNumber}`;
  return '';
};

/** The grey line for the numbers given before the registry existed (only the first registry year has one). */
export const earlierNumbersNote = (startNumber: number): string | null =>
  startNumber > 1 ? `Numerele mai mici de ${startNumber} au fost date înainte de registru.` : null;

export class RegistryPdfService {
  private settingsService = new SettingsService();

  constructor(private registryService: RegistryService) {}

  async buildYearPdf(year: number): Promise<Buffer> {
    const yearRow = await this.registryService.getYear(year);
    if (!yearRow) throw new NotFoundError('Anul nu există în registru.');

    const [entries, settings] = await Promise.all([
      this.registryService.list({ year }),
      this.settingsService.getSettings(),
    ]);

    const rows = [...entries].sort((a, b) => a.number - b.number).map((entry) => ({
      number: entry.number,
      date: displayDate(entry.registeredOn),
      type: entry.direction === 'in' ? 'Intrare' : 'Ieșire',
      subject: entry.subject,
      counterparty: entry.counterparty ?? '',
      notes: notesFor(entry),
      cancelled: Boolean(entry.cancelledAt),
    }));

    const data = {
      churchName: settings.church_name || '',
      year,
      rows,
      earlierNumbersNote: earlierNumbersNote(yearRow.startNumber),
      closingNote: yearRow.closedAt ? yearRow.closingNote : null,
    };

    const outputPath = path.join(os.tmpdir(), `registry_${year}_${Date.now()}.pdf`);
    try {
      await pdfGenerator.generateFromTemplate('registry_year', data, outputPath, {
        landscape: true,
        verticalMargin: '12mm',
      });
      return await fs.readFile(outputPath);
    } finally {
      await fs.rm(outputPath, { force: true });
    }
  }
}
