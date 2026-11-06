import type { CertificateRequest } from '../repositories/CertificateRepository';
import { SettingsService } from './SettingsService';
import { Logger } from '../utils/logger';
import { pdfGenerator } from '../utils/pdfGenerator';
import { pool } from '../config/database';
import { DocumentSignatoriesService, NO_SIGNATORY_NAMES, type SignatoryNames } from './DocumentSignatoriesService';
import {
  Audience, CERTIFICATE_AUDIENCE, Gender, asGender, certificateValues, isBlankHtml, isCertificateType, renderTemplate,
  sanitizeCertificateHtml,
} from './certificateText';
import { CertificateTemplateService, bodyFor } from './CertificateTemplateService';
import { CertificateRequestTemplateService, requestBodyFor } from './CertificateRequestTemplateService';
import path from 'path';
import fs from 'fs/promises';

const logger = new Logger('CertificatePdfService');

/** The certificate date always comes from the registry; an old admin-supplied date in notes is dropped. */
export function withoutCertificateDate(data: Record<string, unknown>): Record<string, unknown> {
  const { certificateDate: _ignored, ...rest } = data;
  return rest;
}

const MAX_TITLE = 200;

/**
 * Fields the approval dialog sends, ready to store as the request's notes: no certificate date; the edited
 * text (bodyHtml) sanitized, or dropped when emptied so the template is used; title and genders checked.
 */
export function cleanUpdatedData(data: Record<string, unknown>): Record<string, unknown> {
  const rest = withoutCertificateDate(data);
  if (typeof rest.bodyHtml !== 'string' || isBlankHtml(rest.bodyHtml)) {
    delete rest.bodyHtml;
  } else {
    rest.bodyHtml = sanitizeCertificateHtml(rest.bodyHtml);
  }
  const title = typeof rest.title === 'string' ? rest.title.trim().slice(0, MAX_TITLE) : '';
  if (title) rest.title = title;
  else delete rest.title;
  for (const key of ['gender', 'childGender']) {
    if (!asGender(rest[key])) delete rest[key];
  }
  return rest;
}

function parseNotes(notes: string | null | undefined): Record<string, unknown> {
  if (!notes) return {};
  try {
    const parsed = JSON.parse(notes);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/** Date from a `dd.mm.yyyy` certificate date, or today when it can't be read. */
function certificateDay(certificateDate: string): Date {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(certificateDate);
  return match ? new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1])) : new Date();
}

/** Fields typed in the approval dialog that the certificate text is filled from. */
export interface DraftFields {
  transferToChurch?: string;
  childName?: string;
  schoolName?: string;
  className?: string;
  /** The variant chosen in the dialog (men's or women's text), over what the records say */
  gender?: string;
}

export const DRAFT_FIELD_NAMES: (keyof DraftFields)[] = ['transferToChurch', 'childName', 'schoolName', 'className', 'gender'];

/**
 * Where the gender behind the text comes from: chosen in the dialog, given on the request form,
 * or read from the member record. Null when nothing says, and the men's text is shown until one is chosen.
 */
export type GenderSource = 'chosen' | 'request' | 'record' | null;

/** A certificate as the editor and the PDF show it: header, title, text and signatures. */
export interface CertificateDraft {
  churchName: string;
  churchAddress: string;
  pastorName: string;
  secretaryName: string;
  signPastor: boolean;
  signSecretary: boolean;
  showStamp: boolean;
  audience: Audience;
  /** The title saved on the request, or the template's */
  title: string;
  templateTitle: string;
  /** The text saved on the request, or the template filled for the fields given */
  bodyHtml: string;
  /** The template filled for the fields and gender given, so the editor can reset to it */
  defaultBodyHtml: string;
  gender: Gender | null;
  genderSource: GenderSource;
}

/** Member snapshot stored on the request, in the shape the PDF templates expect. */
export function memberDataFrom(request: CertificateRequest): Record<string, unknown> {
  const r = request as CertificateRequest & Record<string, unknown>;
  return {
    id: r.member_id,
    full_name: r.member_full_name,
    email: r.member_email,
    phone_number: r.member_phone_number,
    birth_date: r.member_birth_date,
    gender: r.member_gender,
    address_city: r.member_address_city,
    address_street: r.member_address_street,
    address_street_no: r.member_address_street_no,
    baptism_date: r.member_baptism_date,
    baptism_church: r.member_baptism_church,
    baptised_by: r.member_baptised_by,
    member_since: r.member_since,
    member_method: r.member_method,
  };
}

/** Renders request and certificate PDFs into uploads/certificates. */
export class CertificatePdfService {
  private settingsService = new SettingsService();
  private signatoriesService = new DocumentSignatoriesService();
  private templates = new CertificateTemplateService();
  private requestTemplates = new CertificateRequestTemplateService();

  /** Header, signatures and text of a certificate, as the PDF will print them. */
  async getDraft(request: CertificateRequest, fields: DraftFields, issuedOn: Date): Promise<CertificateDraft> {
    const type = request.certificate_type;
    if (!isCertificateType(type)) {
      throw new Error(`Unknown certificate type: ${type}`);
    }
    const [settings, template, signatories] = await Promise.all([
      this.settingsService.getSettings(),
      this.templates.get(type),
      this.signatoryNames(),
    ]);
    const churchName = settings.church_name || '';
    const member = memberDataFrom(request);
    const notes = parseNotes(request.notes);
    const field = (name: keyof DraftFields) =>
      (fields[name] ?? notes[name]) as string | undefined;
    const audience = CERTIFICATE_AUDIENCE[type];
    const { gender, source } = await this.resolveGender(audience, fields, notes, member);

    const values = certificateValues({
      fullName: member.full_name as string | undefined,
      birthDate: member.birth_date as Date | string | undefined,
      memberSince: member.member_since as Date | string | undefined,
      baptismDate: member.baptism_date as Date | string | undefined,
      baptismChurch: member.baptism_church as string | undefined,
      transferToChurch: field('transferToChurch'),
      childName: field('childName'),
      schoolName: field('schoolName'),
      className: field('className'),
      churchName,
      churchAddress: settings.church_address,
      issuedOn,
    });
    const defaultBodyHtml = renderTemplate(bodyFor(template, gender), values);
    const saved = typeof notes.bodyHtml === 'string' && !isBlankHtml(notes.bodyHtml)
      ? sanitizeCertificateHtml(notes.bodyHtml)
      : null;
    const savedTitle = typeof notes.title === 'string' && notes.title.trim() ? notes.title.trim() : null;

    return {
      churchName,
      churchAddress: settings.church_address || '',
      ...signatories,
      signPastor: template.signPastor,
      signSecretary: template.signSecretary,
      showStamp: template.showStamp,
      audience,
      title: savedTitle ?? template.title,
      templateTitle: template.title,
      bodyHtml: saved ?? defaultBodyHtml,
      defaultBodyHtml,
      gender,
      genderSource: source,
    };
  }

  /** The gender whose text a certificate uses, and what says so (see GenderSource). */
  private async resolveGender(
    audience: Audience,
    fields: DraftFields,
    notes: Record<string, unknown>,
    member: Record<string, unknown>
  ): Promise<{ gender: Gender | null; source: GenderSource }> {
    const chosen = asGender(fields.gender) ?? asGender(notes.gender);
    if (chosen) return { gender: chosen, source: 'chosen' };
    if (audience === 'child') {
      const given = asGender(notes.childGender);
      if (given) return { gender: given, source: 'request' };
      const childName = (typeof fields.childName === 'string' && fields.childName.trim())
        || (typeof notes.childName === 'string' && notes.childName.trim())
        || String(member.full_name ?? '');
      const found = asGender(await this.findGenderByName(childName));
      return { gender: found, source: found ? 'record' : null };
    }
    const recorded = asGender(member.gender);
    return { gender: recorded, source: recorded ? 'record' : null };
  }

  /** Gender of the one living member with this exact name, or undefined when none or several match. */
  private async findGenderByName(fullName: string): Promise<string | undefined> {
    if (!fullName) return undefined;
    try {
      const result = await pool.query(
        `SELECT DISTINCT gender FROM members
         WHERE deleted IS NOT TRUE AND LOWER(TRIM(full_name)) = LOWER(TRIM($1)) AND gender IN ('M', 'F')`,
        [fullName]
      );
      return result.rows.length === 1 ? result.rows[0].gender : undefined;
    } catch (error) {
      logger.error('Failed to look up the child gender', error as Error);
      return undefined;
    }
  }

  /** Renders the request PDF and returns its disk path. */
  async generateRequestPDF(
    request: CertificateRequest,
    member: unknown
  ): Promise<string> {
    const uploadsDir = path.join(
      process.cwd(),
      'uploads',
      'certificates'
    );
    await fs.mkdir(uploadsDir, { recursive: true });

    const memberData = member as Record<string, unknown>;
    const fileName = `request_${request.certificate_type}_${memberData.id}_${Date.now()}.pdf`;
    const filePath = path.join(uploadsDir, fileName);

    let additionalData = {};
    let notesText = '';
    if (request.notes) {
      try {
        additionalData = JSON.parse(request.notes);
        // Create a readable notes text from the additional data
        // Filter out standard fields and create a formatted text
        const standardFields = [
          'transferToChurch',
          'applicantName',
          'childName',
          'schoolName',
          'className',
          'certificateDate',
          'manualVerificationRequired',
          'siblings',
          'bodyHtml',
          'childGender',
        ];
        const customFields = Object.entries(additionalData)
          .filter(([key]) => !standardFields.includes(key))
          .flatMap(([key, value]) => key === 'grades' && Array.isArray(value)
            ? value.map((grade: { date: string; grade: string }) => `Notă: ${grade.date} — ${grade.grade}`)
            : [`${key}: ${value}`])
          .join('\n');
        notesText = customFields || '';
      } catch (e) {
        // Ignore JSON parse errors
        notesText = request.notes; // Fallback to raw notes if not JSON
      }
    }

    const type = request.certificate_type;
    if (!isCertificateType(type)) {
      throw new Error(`Unknown certificate type: ${type}`);
    }
    const [settings, template] = await Promise.all([
      this.settingsService.getSettings(),
      this.requestTemplates.get(type),
    ]);
    const notes = additionalData as Record<string, unknown>;
    const text = (value: unknown) => (typeof value === 'string' ? value : undefined);
    const values = certificateValues({
      fullName: text(memberData.full_name),
      birthDate: memberData.birth_date as Date | string | undefined,
      transferToChurch: text(notes.transferToChurch),
      childName: text(notes.childName),
      schoolName: text(notes.schoolName),
      className: text(notes.className),
      churchName: settings.church_name || '',
      churchAddress: settings.church_address,
      issuedOn: new Date(),
    });

    // The request speaks for the applicant: Subsemnatul / Subsemnata follows the member who asks.
    await pdfGenerator.generateFromTemplate(
      'requests/request',
      {
        bodyHtml: renderTemplate(requestBodyFor(template, asGender(memberData.gender)), values),
        notes: notesText,
        requestDate: values.data,
      },
      filePath
    );

    return filePath;
  }

  /** Renders the certificate PDF into uploads/certificates and returns its disk path (also used by re-issue). */
  async generateCertificatePDF(
    request: CertificateRequest,
    member: unknown,
    certificateNumber: string,
    certificateDate: string
  ): Promise<string> {
    const uploadsDir = path.join(
      process.cwd(),
      'uploads',
      'certificates'
    );
    await fs.mkdir(uploadsDir, { recursive: true });

    const memberData = member as Record<string, unknown>;
    const fileName = `certificate_${request.certificate_type}_${memberData.id}_${Date.now()}.pdf`;
    const filePath = path.join(uploadsDir, fileName);

    const draft = await this.getDraft(request, {}, certificateDay(certificateDate));
    const grades = request.certificate_type === 'sunday_school' ? parseNotes(request.notes).grades : undefined;

    await pdfGenerator.generateFromTemplate(
      'certificates/certificate',
      {
        ...draft,
        certificateNumber,
        certificateDate,
        grades: Array.isArray(grades) && grades.length > 0 ? grades : undefined,
      },
      filePath
    );

    return filePath;
  }

  /** Main pastor and secretary from the church's document signatories; the secretary falls back to the role. */
  async signatoryNames(): Promise<SignatoryNames> {
    const names = await this.signatoriesService.getSignatoryNames().catch((error: Error) => {
      logger.error('Failed to fetch document signatories', error);
      return NO_SIGNATORY_NAMES;
    });
    return { ...names, secretaryName: names.secretaryName || await this.findSecretaryName() };
  }

  /** Name of the first active secretary, printed on the certificate; empty when none is found. */
  private async findSecretaryName(): Promise<string> {
    let secretaryName = '';
    try {
      const secretaryResult = await pool.query(
        `SELECT m.full_name
         FROM users u
         JOIN user_roles ur ON u.id = ur.user_id
         JOIN roles r ON ur.role_id = r.id
         JOIN members m ON u.member_id = m.id
         WHERE r.name = 'secretary'
         AND u.is_active IS TRUE
         AND m.deleted IS not TRUE
         ORDER BY m.full_name
         LIMIT 1`
      );
      if (secretaryResult.rows.length > 0) {
        secretaryName = secretaryResult.rows[0].full_name;
      }
    } catch (error) {
      logger.error('Failed to fetch secretary name', error as Error);
    }
    return secretaryName;
  }
}
