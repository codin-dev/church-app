import {
  CertificateRepository,
  CertificateRequest,
  Certificate,
} from '../repositories/CertificateRepository';
import { RegistryRepository } from '../repositories/RegistryRepository';
import { inTransaction } from '../access/transaction';
import { setAuditActor } from '../audit/actor';
import { formatRegistryDate, registryDateFor } from '../utils/registryDate';
import { MemberService } from './MemberService';
import { CertificatePdfService, cleanUpdatedData, memberDataFrom } from './CertificatePdfService';
import { CertificateNotificationService } from './CertificateNotificationService';
import {
  ALREADY_PROCESSED, GENERATION_FAILED, allocateIncoming, cancelOutgoingNumber, certificateSubject,
} from './certificateRegistry';
import { NotFoundError, ValidationError } from '../utils/errors';
import { assertChurchNamed } from './assertChurchNamed';
import { Logger } from '../utils/logger';
import path from 'path';
import fs from 'fs/promises';

const logger = new Logger('CertificateIssueService');

/** Decisions on a request that touch the registry: approve (issue), reject, regenerate. */
export class CertificateIssueService {
  private certificateRepository = new CertificateRepository();
  private registryRepository = new RegistryRepository();
  private memberService = new MemberService();
  private pdfService = new CertificatePdfService();
  private notifications = new CertificateNotificationService();

  /** Number the request's certificate should get: the request takes next_number first, unless it already has one. */
  async getNextCertificateNumber(requestId: number): Promise<string> {
    const [nextNumber, incoming] = await Promise.all([
      this.certificateRepository.getNextRegistryNumber(registryDateFor(new Date()).year),
      this.registryRepository.findBySource('certificate_request', requestId),
    ]);
    return String(incoming && !incoming.cancelledAt ? nextNumber : nextNumber + 1);
  }

  async approveRequest(
    id: number,
    approvedBy: number,
    updatedData?: Record<string, unknown>,
    confirmPublicApplicant = false
  ): Promise<{ request: CertificateRequest; certificate: Certificate }> {
    await assertChurchNamed();
    const request = await this.certificateRepository.findRequestById(id);

    if (!request) {
      throw new NotFoundError('Cererea nu a fost găsită');
    }

    if (request.status !== 'pending') {
      throw new ValidationError(
        'Doar cererile în așteptare pot fi aprobate'
      );
    }

    if (request.request_source === 'public' && !confirmPublicApplicant) {
      throw new ValidationError(
        'Verificați manual identitatea solicitantului înainte de emiterea adeverinței'
      );
    }

    // Prepare updated request data before generating the certificate.
    if (updatedData && Object.keys(updatedData).length > 0) {
      request.notes = JSON.stringify(cleanUpdatedData(updatedData));
    }

    // Step 1: take both numbers and commit them, so a failure below leaves the outgoing one cancelled, not lost.
    // On a retry, allocate returns the request's existing incoming row and only the outgoing number is new.
    // One clock reading for both numbers, so they always land in the same year and on the same day.
    const now = new Date();
    const outgoing = await inTransaction(async (client) => {
      await setAuditActor(client, { userId: approvedBy, source: 'certificate' });
      const incoming = await allocateIncoming(client, request, approvedBy, now);
      const outgoing = await this.registryRepository.allocate(client, {
        direction: 'out',
        category: 'certificate',
        subject: certificateSubject(request),
        // source_id is filled in by issueRequest once the certificate row exists
        sourceType: 'certificate',
        linkedEntryId: incoming.id,
        createdBy: approvedBy,
      }, now);
      return outgoing;
    });
    const certificateNumber = String(outgoing.number);

    // Step 2: render outside any transaction (never hold the year lock while rendering).
    // Step 3: issue the certificate and point its registry row at it.
    let filePath: string | null = null;
    let issuedRequest: CertificateRequest;
    let certificate: Certificate;
    // Set when the request changed status meanwhile (another approval or a rejection won).
    let alreadyProcessed = false;
    try {
      filePath = await this.pdfService.generateCertificatePDF(
        request, memberDataFrom(request), certificateNumber, formatRegistryDate(outgoing.registeredOn)
      );
      const webPath = `/uploads/certificates/${path.basename(filePath)}`;
      const result = await inTransaction(async (client) => {
        await setAuditActor(client, { userId: approvedBy, source: 'certificate' });
        const issued = await this.certificateRepository.issueRequest(client, {
          id,
          approvedBy,
          confirmPublicApplicant,
          notes: request.notes ?? undefined,
          filePath: webPath,
          certificateNumber,
          registryEntryId: outgoing.id,
        });
        if (!issued) {
          alreadyProcessed = true;
          throw new ValidationError('Cererea nu mai este în așteptare sau nu a fost verificată');
        }
        return issued;
      });
      issuedRequest = result.request;
      certificate = result.certificate;
    } catch (error) {
      await cancelOutgoingNumber(
        outgoing.id, alreadyProcessed ? ALREADY_PROCESSED : GENERATION_FAILED
      );
      if (filePath) await fs.unlink(filePath).catch(() => undefined);
      throw error;
    }

    logger.info('Certificate request approved and issued', { requestId: id, approvedBy });
    this.notifications.notifyCertificateReady(request, certificate.certificate_number);
    if (request.request_source === 'public') {
      void this.notifications.notifyPublicRequest(issuedRequest, 'issued');
    }

    logger.info('Certificate issued after approval', {
      requestId: id,
      certificateId: certificate.id,
      filePath: certificate.file_path,
    });

    // If this is a transfer certificate, automatically update member status
    if (request.certificate_type === 'transfer' && request.member_id) {
      await this.markMemberTransferred(request, certificate, approvedBy);
    }

    return { request: issuedRequest, certificate };
  }

  /** Sets the member's status to transfer once a transfer certificate is issued; never fails the issue. */
  private async markMemberTransferred(
    request: CertificateRequest,
    certificate: Certificate,
    approvedBy: number
  ): Promise<void> {
    if (!request.member_id) return;
    try {
      // Parse additionalData to get the church they're transferring to
      let transferToChurch = 'Necunoscut';
      if (request.notes) {
        try {
          const additionalData = JSON.parse(request.notes);
          transferToChurch = additionalData.transferToChurch || 'Necunoscut';
        } catch (e) {
          // If can't parse, use default
        }
      }

      // Update member status to transfer (this will also cascade to dependents)
      await this.memberService.updateMemberStatus(
        request.member_id,
        'transfer',
        'transfer',
        transferToChurch,
        `Transfer automat la emiterea adeverinței #${certificate.id}`,
        approvedBy,
        'certificate'
      );

      logger.info('Member status automatically updated to transfer after certificate issuance', {
        requestId: request.id,
        certificateId: certificate.id,
        memberId: request.member_id,
        transferToChurch,
      });
    } catch (error) {
      // Log error but don't fail certificate issuance
      logger.error('Failed to automatically update member status', error as Error);
    }
  }

  async regenerateCertificate(
    requestId: number,
    regeneratedBy: number,
    updatedData?: Record<string, unknown>
  ): Promise<{ request: CertificateRequest; certificate: Certificate }> {
    await assertChurchNamed();
    const request = await this.certificateRepository.findRequestById(requestId);

    if (!request) {
      throw new NotFoundError('Cererea nu a fost găsită');
    }

    if (request.status !== 'issued') {
      throw new ValidationError(
        'Doar adeverințele emise pot fi regenerate'
      );
    }

    const existingCertificate = await this.certificateRepository.findCertificateByRequestId(requestId);
    if (!existingCertificate) {
      throw new NotFoundError('Adeverința emisă nu a fost găsită');
    }

    // The number never changes; the date is the registry's (the issue date for pre-registry certificates).
    // A cancelled number must not be printed again: the certificate is re-issued with a new number instead.
    const registryEntry = await this.registryRepository.findBySource('certificate', existingCertificate.id);
    if (registryEntry?.cancelledAt) {
      throw new ValidationError('Numărul acestei adeverințe a fost anulat. Folosește «Emite din nou cu număr nou».');
    }

    if (updatedData && Object.keys(updatedData).length > 0) {
      const updatedNotes = JSON.stringify(cleanUpdatedData(updatedData));
      await this.certificateRepository.updateRequestNotes(requestId, updatedNotes);
      request.notes = updatedNotes;
    }

    const registryDate = registryEntry?.registeredOn
      ?? registryDateFor(new Date(existingCertificate.issued_at)).date;

    const filePath = await this.pdfService.generateCertificatePDF(
      request,
      memberDataFrom(request),
      existingCertificate.certificate_number || '',
      formatRegistryDate(registryDate)
    );

    const fileName = path.basename(filePath);
    const webPath = `/uploads/certificates/${fileName}`;

    await this.certificateRepository.updateCertificateFilePath(existingCertificate.id, webPath);

    logger.info('Certificate regenerated', {
      requestId,
      certificateId: existingCertificate.id,
      regeneratedBy,
      filePath: webPath,
    });

    const certificate = await this.certificateRepository.findCertificateById(existingCertificate.id);
    if (!certificate) {
      throw new NotFoundError('Adeverința regenerată nu a fost găsită');
    }

    return { request, certificate };
  }

  async rejectRequest(
    id: number,
    rejectedBy: number,
    rejectionReason: string
  ): Promise<CertificateRequest> {
    const request = await this.certificateRepository.findRequestById(id);

    if (!request) {
      throw new NotFoundError('Cererea nu a fost găsită');
    }

    if (request.status !== 'pending') {
      throw new ValidationError(
        'Doar cererile în așteptare pot fi respinse'
      );
    }

    if (!rejectionReason || rejectionReason.trim().length === 0) {
      throw new ValidationError('Motivul respingerii este obligatoriu');
    }

    const rejected = await inTransaction(async (client) => {
      await setAuditActor(client, { userId: rejectedBy, source: 'certificate' });
      const row = await this.certificateRepository.rejectRequest(id, rejectedBy, rejectionReason, client);
      if (!row) {
        throw new ValidationError('Cererea nu mai este în așteptare');
      }
      await allocateIncoming(client, request, rejectedBy);
      return row;
    });

    logger.info('Certificate request rejected', {
      requestId: id,
      rejectedBy,
    });

    if (request.request_source === 'public') {
      void this.notifications.notifyPublicRequest(rejected, 'rejected', rejectionReason);
    }

    return rejected;
  }
}
