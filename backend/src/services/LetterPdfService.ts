import path from 'path';
import fs from 'fs/promises';
import * as fsSync from 'fs';
import type { LetterRow } from '../repositories/LetterRepository';
import { pdfGenerator } from '../utils/pdfGenerator';
import { NotFoundError } from '../utils/errors';
import { SettingsService } from './SettingsService';
import { CertificatePdfService } from './CertificatePdfService';
import { sanitizeCertificateHtml } from './certificateText';

export interface LetterHeader {
  churchName: string;
  churchAddress: string;
  pastorName: string;
  secretaryName: string;
}

/** Letter PDFs in uploads/letters, printed with the church header and signatures, like certificates. */
export class LetterPdfService {
  private settingsService = new SettingsService();
  private certificatePdf = new CertificatePdfService();

  /** Church name and address and the signatories' names, as a letter prints them. */
  async header(): Promise<LetterHeader> {
    const [settings, signatories] = await Promise.all([
      this.settingsService.getSettings(),
      this.certificatePdf.signatoryNames(),
    ]);
    return {
      churchName: settings.church_name || '',
      churchAddress: settings.church_address || '',
      ...signatories,
    };
  }

  /** Renders the letter and returns its web path (`/uploads/letters/…`). */
  async generate(letter: LetterRow, letterNumber: string): Promise<string> {
    const uploadsDir = path.join(process.cwd(), 'uploads', 'letters');
    await fs.mkdir(uploadsDir, { recursive: true });
    const fileName = `letter_${letter.id}_${Date.now()}.pdf`;

    await pdfGenerator.generateFromTemplate('letters/letter', {
      ...await this.header(),
      letterNumber,
      recipientName: letter.recipient_name,
      recipientAddressLines: letter.recipient_address.split('\n').map(line => line.trim()).filter(Boolean),
      title: letter.title,
      bodyHtml: sanitizeCertificateHtml(letter.body_html),
      signPastor: letter.sign_pastor,
      signSecretary: letter.sign_secretary,
      showStamp: letter.show_stamp,
    }, path.join(uploadsDir, fileName));

    return `/uploads/letters/${fileName}`;
  }

  stream(letter: LetterRow): fsSync.ReadStream {
    if (!letter.file_path) throw new NotFoundError('Scrisoarea nu are un fișier PDF');
    const filePath = path.join(process.cwd(), 'uploads', letter.file_path.replace(/^\/uploads\//, ''));
    if (!fsSync.existsSync(filePath)) throw new NotFoundError('Fișierul scrisorii nu a fost găsit pe server');
    return fsSync.createReadStream(filePath);
  }
}
