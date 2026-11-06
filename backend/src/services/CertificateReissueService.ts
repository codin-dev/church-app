import path from 'path';
import fs from 'fs/promises';
import { CertificateRepository, CertificateRequest, Certificate } from '../repositories/CertificateRepository';
import { CertificateReissueRepository } from '../repositories/CertificateReissueRepository';
import { RegistryRepository } from '../repositories/RegistryRepository';
import { CertificatePdfService, memberDataFrom } from './CertificatePdfService';
import { GENERATION_FAILED, cancelOutgoingNumber, certificateSubject } from './certificateRegistry';
import { inTransaction } from '../access/transaction';
import { setAuditActor } from '../audit/actor';
import { formatRegistryDate } from '../utils/registryDate';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors';
import { assertChurchNamed } from './assertChurchNamed';
import { Logger } from '../utils/logger';

const logger = new Logger('CertificateReissueService');

const ALREADY_REISSUED = 'Adeverința fusese deja emisă din nou';
const CERTIFICATE_DELETED = 'Adeverința a fost ștearsă';

/**
 * Re-issues a certificate whose number was cancelled: a new outgoing number, a new PDF.
 * The cancelled row keeps pointing at the certificate; the new row points at it too.
 */
export class CertificateReissueService {
  private certificateRepository = new CertificateRepository();
  private reissueRepository = new CertificateReissueRepository();
  private registryRepository = new RegistryRepository();
  private pdfService = new CertificatePdfService();

  async reissueCertificate(
    certificateId: number,
    userId: number
  ): Promise<{ request: CertificateRequest; certificate: Certificate }> {
    await assertChurchNamed();
    const existing = await this.certificateRepository.findCertificateById(certificateId);
    if (!existing) throw new NotFoundError('Adeverința nu a fost găsită');
    const request = await this.certificateRepository.findRequestById(existing.request_id);
    if (!request) throw new NotFoundError('Cererea nu a fost găsită');

    const current = await this.registryRepository.findBySource('certificate', certificateId);
    if (!current) {
      throw new ValidationError('Adeverința nu are număr în registru; nu poate fi emisă din nou.');
    }
    if (!current.cancelledAt) {
      throw new ValidationError('Adeverința are deja un număr valid. Folosește «Regenerează».');
    }
    // Certificates issued before the registry have no incoming row: the new number is then unlinked.
    const incoming = await this.registryRepository.findBySource('certificate_request', request.id);
    const linkedEntryId = incoming && !incoming.cancelledAt ? incoming.id : undefined;

    // Step 1: take the new number and commit it, so a failure below leaves it cancelled, not lost.
    const outgoing = await inTransaction(async (client) => {
      await setAuditActor(client, { userId, source: 'certificate' });
      return this.registryRepository.allocate(client, {
        direction: 'out',
        category: 'certificate',
        subject: certificateSubject(request),
        // source_id is filled in once the certificate carries the new number
        sourceType: 'certificate',
        linkedEntryId,
        createdBy: userId,
      });
    });
    const certificateNumber = String(outgoing.number);

    // Step 2: render outside any transaction. Step 3: give the certificate its new number and PDF.
    let filePath: string | null = null;
    // Why the save was refused, if it was: the certificate was deleted, or another re-issue won.
    let refusal: string | null = null;
    let certificate: Certificate;
    try {
      filePath = await this.pdfService.generateCertificatePDF(
        request, memberDataFrom(request), certificateNumber, formatRegistryDate(outgoing.registeredOn)
      );
      const webPath = `/uploads/certificates/${path.basename(filePath)}`;
      certificate = await inTransaction(async (client) => {
        await setAuditActor(client, { userId, source: 'certificate' });
        const updated = await this.reissueRepository.reissue(client, {
          certificateId, certificateNumber, filePath: webPath, registryEntryId: outgoing.id,
        });
        if (updated.outcome === 'missing') {
          refusal = CERTIFICATE_DELETED;
          throw new NotFoundError('Adeverința nu a fost găsită');
        }
        if (updated.outcome === 'already_reissued') {
          refusal = ALREADY_REISSUED;
          throw new ConflictError('Adeverința a fost deja emisă din nou');
        }
        return updated.certificate;
      });
    } catch (error) {
      await cancelOutgoingNumber(
        outgoing.id, refusal ?? GENERATION_FAILED
      );
      if (filePath) await fs.unlink(filePath).catch(() => undefined);
      throw error;
    }

    logger.info('Certificate re-issued with a new number', {
      certificateId, requestId: request.id, cancelledEntryId: current.id, registryEntryId: outgoing.id, userId,
    });
    return { request, certificate };
  }
}
