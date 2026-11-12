import { RegistrationRepository } from '../repositories/RegistrationRepository';
import { MemberRepository } from '../repositories/MemberRepository';
import { RegistryRepository } from '../repositories/RegistryRepository';
import { inTransaction } from '../access/transaction';
import { formatRegistryNumber } from '../utils/registryDate';
import type { PoolClient } from 'pg';
import { setAuditActor } from '../audit/actor';
import { NotFoundError, ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';
import { pdfGenerator } from '../utils/pdfGenerator';
import { RegistrationRequest, RegistrationChild, Member } from '../types';
import { normalizePhoneNumber } from '../utils/phoneValidator';
import { EmailService } from './EmailService';
import { mayConfirmTo } from '../utils/confirmationEmailGate';
import { DocumentSignatoriesService } from './DocumentSignatoriesService';
import { SettingsService } from './SettingsService';
import { childrenRows } from '../utils/childrenRows';
import path from 'path';
import os from 'os';
import fs from 'fs/promises';

const logger = new Logger('RegistrationService');

/** Rows of the family's children table; the form allows this many. */
const MAX_CHILDREN = 15;

/** What the public form sends: the request fields plus the two ticked statements. */
export type RegistrationInput = Partial<RegistrationRequest> & {
  commitments_accepted?: boolean;
  /** The commitments the form displayed when it was ticked; must equal the church's current list */
  commitments_shown?: unknown;
  consent_accepted?: boolean;
};

const COMMITMENTS_CHANGED =
  'Angajamentele bisericii s-au schimbat sau nu au putut fi încărcate. Reîncărcați pagina, recitiți-le și bifați din nou.';

const sameList = (a: unknown, b: string[]): boolean =>
  Array.isArray(a) && a.length === b.length && a.every((item, index) => item === b[index]);

const textOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

/** Floor and apartment are free text on the request; members keeps only whole numbers. */
const wholeNumberOrUndefined = (value: string | null): number | undefined =>
  value && /^\d+$/.test(value.trim()) ? parseInt(value.trim(), 10) : undefined;

export class RegistrationService {
  private registrationRepository: RegistrationRepository;
  private memberRepository: MemberRepository;
  private registryRepository: RegistryRepository;
  private emailService: EmailService;

  constructor() {
    this.registrationRepository = new RegistrationRepository();
    this.memberRepository = new MemberRepository();
    this.registryRepository = new RegistryRepository();
    this.emailService = new EmailService();
  }

  private allocateIncoming(client: PoolClient, registration: RegistrationRequest, userId: number) {
    return this.registryRepository.allocate(client, {
      direction: 'in',
      category: 'registration_request',
      subject: `Cerere de înscriere · ${registration.first_name} ${registration.last_name}`,
      sourceType: 'registration_request',
      sourceId: registration.id,
      createdBy: userId,
    });
  }

  async getAllRegistrations(status?: 'pending' | 'approved' | 'rejected') {
    return this.registrationRepository.findAll(status);
  }

  async getRegistrationById(id: number): Promise<RegistrationRequest> {
    const registration = await this.registrationRepository.findById(id);

    if (!registration) {
      throw new NotFoundError('Cererea de înregistrare nu a fost găsită');
    }

    return registration;
  }

  async createRegistration(data: RegistrationInput): Promise<RegistrationRequest> {
    // The commitment is asked only when the church lists commitments in Settings
    const commitments = (await new SettingsService().getChurchIdentity()).commitments;
    const commitmentsRequired = commitments.length > 0;
    // What the person read must be what is stored as accepted. A form that showed no list at all
    // (nothing sent) matches an empty list only.
    if (!sameList(data.commitments_shown ?? [], commitments)) throw new ValidationError(COMMITMENTS_CHANGED);
    this.validateRegistrationData(data, commitmentsRequired);
    const children = this.parseChildren(data.children);

    const rawPhoneNumber = data.phone_number?.trim();
    const phoneNumber = rawPhoneNumber ? normalizePhoneNumber(rawPhoneNumber) : null;
    if (rawPhoneNumber && !phoneNumber) {
      throw new ValidationError('Număr de telefon invalid');
    }

    const email = data.email?.trim() || null;
    const married = data.marital_status === 'M';
    const acceptedAt = new Date();
    const registration = await this.registrationRepository.create({
      first_name: data.first_name?.trim(),
      last_name: data.last_name?.trim(),
      birth_date: data.birth_date,
      gender: data.gender,
      marital_status: data.marital_status,
      baptism_date: textOrNull(data.baptism_date),
      baptism_church: textOrNull(data.baptism_church),
      baptised_by: textOrNull(data.baptised_by),
      address_city: textOrNull(data.address_city),
      address_street: textOrNull(data.address_street),
      address_street_no: textOrNull(data.address_street_no),
      address_block_no: textOrNull(data.address_block_no),
      address_stairway: textOrNull(data.address_stairway),
      address_floor: textOrNull(data.address_floor),
      address_appartment_no: textOrNull(data.address_appartment_no),
      spouse_name: married ? textOrNull(data.spouse_name) : null,
      spouse_religion: married ? textOrNull(data.spouse_religion) : null,
      notes: textOrNull(data.notes),
      children,
      commitments_accepted_at: commitmentsRequired ? acceptedAt : null,
      // What the form listed, kept so the signed form never changes with the settings
      commitments_text: commitmentsRequired ? commitments : null,
      consent_accepted_at: acceptedAt,
      phone_number: phoneNumber,
      email,
    });

    logger.info('Registration request created', { registrationId: registration.id });
    if (email) {
      void mayConfirmTo('registration', email, registration.id)
        .then(may => (may ? this.emailService.sendRegistrationRequestConfirmation(email, `${data.first_name} ${data.last_name}`) : undefined))
        .catch(() => logger.error('Registration confirmation email could not be sent'));
    }

    return registration;
  }

  async approveRegistration(
    id: number,
    reviewedBy: number
  ): Promise<{ registration: RegistrationRequest; member: Member; pdfPath: string }> {
    const registration = await this.registrationRepository.findById(id);

    if (!registration) {
      throw new NotFoundError('Cererea de înregistrare nu a fost găsită');
    }

    if (registration.status !== 'pending') {
      throw new ValidationError(
        'Doar cererile în așteptare pot fi aprobate'
      );
    }

    const memberData: Partial<Member> = {
      first_name: registration.first_name,
      last_name: registration.last_name,
      birth_date: registration.birth_date,
      gender: registration.gender,
      marital_status: (registration.marital_status as 'S' | 'M' | 'W' | 'D') || 'S',
      email: registration.email || undefined,
      phone_number: registration.phone_number || undefined,
      baptised_by: registration.baptised_by || undefined,
      baptism_church: registration.baptism_church || undefined,
      baptism_date: registration.baptism_date || undefined,
      address_city: registration.address_city || undefined,
      address_street: registration.address_street || undefined,
      address_street_no: registration.address_street_no || undefined,
      address_block_no: registration.address_block_no || undefined,
      address_stairway: registration.address_stairway || undefined,
      address_floor: wholeNumberOrUndefined(registration.address_floor),
      address_appartment_no: wholeNumberOrUndefined(registration.address_appartment_no),
      spouse_name: registration.spouse_name || undefined,
      spouse_religion: registration.spouse_religion || undefined,
      notes: registration.notes || undefined,
      is_registered_member: true,
      member_since: new Date(),
      member_method: 'B',
    };

    // Member, status change and number are one unit: a lost race or a closed year leaves no orphan member
    const { member, updatedRegistration, entry } = await inTransaction(async client => {
      await setAuditActor(client, { userId: reviewedBy, source: 'registration' });
      const created = await this.memberRepository.create(memberData, reviewedBy, client);
      const row = await this.registrationRepository.approve(id, reviewedBy, created.id, client);
      if (!row) {
        throw new ValidationError('Cererea nu mai este în așteptare');
      }
      return { member: created, updatedRegistration: row, entry: await this.allocateIncoming(client, row, reviewedBy) };
    });

    // After commit: a failed PDF keeps the number, the request was really received
    const pdfPath = await this.generateRegistrationPDF(
      updatedRegistration,
      member,
      formatRegistryNumber(entry.number, entry.registeredOn)
    );

    logger.info('Registration approved', {
      registrationId: id,
      memberId: member.id,
      reviewedBy,
    });

    return {
      registration: updatedRegistration,
      member,
      pdfPath,
    };
  }

  async rejectRegistration(
    id: number,
    reviewedBy: number,
    reason: string
  ): Promise<RegistrationRequest> {
    const registration = await this.registrationRepository.findById(id);

    if (!registration) {
      throw new NotFoundError('Cererea de înregistrare nu a fost găsită');
    }

    if (registration.status !== 'pending') {
      throw new ValidationError(
        'Doar cererile în așteptare pot fi respinse'
      );
    }

    if (!reason || reason.trim().length === 0) {
      throw new ValidationError('Motivul respingerii este obligatoriu');
    }

    const updatedRegistration = await inTransaction(async client => {
      await setAuditActor(client, { userId: reviewedBy, source: 'registration' });
      const row = await this.registrationRepository.reject(id, reviewedBy, reason, client);
      if (!row) {
        throw new ValidationError('Cererea nu mai este în așteptare');
      }
      await this.allocateIncoming(client, row, reviewedBy);
      return row;
    });

    logger.info('Registration rejected', {
      registrationId: id,
      reviewedBy,
      reason,
    });

    return updatedRegistration;
  }

  /**
   * The request as the paper "Cerere de membru", to print, sign and stamp. Written to a temporary
   * file; the caller sends it and deletes it.
   */
  async generateRequestPdf(id: number): Promise<{ filePath: string; fileName: string }> {
    const registration = await this.getRegistrationById(id);
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'registration-'));
    const fileName = `cerere_membru_${registration.last_name}_${registration.first_name}.pdf`
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_');
    const entry = await this.registryRepository.findBySource('registration_request', id);
    const registryNumber = entry ? formatRegistryNumber(entry.number, entry.registeredOn) : undefined;
    const filePath = await this.writeRegistrationPdf(registration, path.join(dir, fileName), registryNumber);
    return { filePath, fileName };
  }

  private async generateRegistrationPDF(
    registration: RegistrationRequest,
    member: Member,
    registryNumber?: string
  ): Promise<string> {
    const uploadsDir = path.join(process.cwd(), 'uploads', 'registrations');
    await fs.mkdir(uploadsDir, { recursive: true });

    const fileName = `registration_${member.id}_${Date.now()}.pdf`;
    return this.writeRegistrationPdf(registration, path.join(uploadsDir, fileName), registryNumber);
  }

  private async writeRegistrationPdf(
    registration: RegistrationRequest,
    filePath: string,
    registryNumber?: string
  ): Promise<string> {
    const pdfData = {
      id: registration.id,
      registryNumber,
      firstName: registration.first_name,
      lastName: registration.last_name,
      birthDate: registration.birth_date,
      maritalStatus: registration.marital_status,
      email: registration.email,
      phoneNumber: registration.phone_number,
      city: registration.address_city,
      street: registration.address_street,
      streetNo: registration.address_street_no,
      blockNo: registration.address_block_no,
      stairway: registration.address_stairway,
      floor: registration.address_floor,
      apartmentNo: registration.address_appartment_no,
      baptismDate: registration.baptism_date,
      baptismChurch: registration.baptism_church,
      baptisedBy: registration.baptised_by,
      spouseName: registration.spouse_name,
      spouseReligion: registration.spouse_religion,
      ...childrenRows((registration.children ?? []).map((child, index) => ({ ...child, number: index + 1 }))),
      commitmentsAcceptedAt: registration.commitments_accepted_at,
      consentAcceptedAt: registration.consent_accepted_at,
      notes: registration.notes,
      submittedAt: registration.submitted_at,
      ...(await new DocumentSignatoriesService().getSignatoryNames()),
      ...(await new SettingsService().getDocumentChurch()),
      // After the church spread, so today's settings never replace what this request was sent with
      commitments: registration.commitments_text ?? [],
    };

    await pdfGenerator.generateFromTemplate('registration_form', pdfData, filePath, { verticalMargin: '12mm' });
    return filePath;
  }


  /** Keeps the children rows that have a name; each needs first name, last name, birth date and sex. */
  private parseChildren(value: unknown): RegistrationChild[] {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value)) throw new ValidationError('Lista copiilor nu este validă');
    const children = value
      .map(row => ({
        first_name: textOrNull(row?.first_name) ?? '',
        last_name: textOrNull(row?.last_name) ?? '',
        birth_date: textOrNull(row?.birth_date) ?? '',
        gender: row?.gender,
      }))
      .filter(child => child.first_name || child.last_name || child.birth_date);
    if (children.length > MAX_CHILDREN) {
      throw new ValidationError(`Puteți trece cel mult ${MAX_CHILDREN} copii`);
    }
    for (const child of children) {
      if (!child.first_name || !child.last_name) {
        throw new ValidationError('Completați numele și prenumele fiecărui copil');
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(child.birth_date) || Number.isNaN(Date.parse(child.birth_date))) {
        throw new ValidationError(`Data nașterii lipsește sau nu este validă pentru ${child.first_name}`);
      }
      if (child.gender !== 'M' && child.gender !== 'F') {
        throw new ValidationError(`Alegeți dacă ${child.first_name} este băiat sau fată`);
      }
    }
    return children;
  }

  private validateRegistrationData(data: RegistrationInput, commitmentsRequired: boolean): void {
    if (commitmentsRequired && data.commitments_accepted !== true) {
      throw new ValidationError('Este necesar angajamentul de a respecta rânduiala bisericii');
    }

    if (data.consent_accepted !== true) {
      throw new ValidationError('Este necesar acordul pentru prelucrarea datelor personale');
    }

    if (!data.first_name || data.first_name.trim().length === 0) {
      throw new ValidationError('Prenumele este obligatoriu');
    }

    if (!data.last_name || data.last_name.trim().length === 0) {
      throw new ValidationError('Numele de familie este obligatoriu');
    }

    if (!data.birth_date) {
      throw new ValidationError('Data nașterii este obligatorie');
    }

    if (!data.gender || !['M', 'F'].includes(data.gender)) {
      throw new ValidationError('Genul trebuie să fie M sau F');
    }

    if (data.email && data.email.trim().length > 0 && !this.isValidEmail(data.email)) {
      throw new ValidationError('Email invalid');
    }
  }

  private isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }
}
