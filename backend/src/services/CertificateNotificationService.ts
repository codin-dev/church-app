import type { CertificateRequest } from '../repositories/CertificateRepository';
import { EmailService } from './EmailService';
import { smsService } from '../utils/smsService';
import { Logger } from '../utils/logger';

const logger = new Logger('CertificateNotificationService');

/** Tells the member or the public applicant what happened to a certificate request. Never throws. */
export class CertificateNotificationService {
  private emailService = new EmailService();

  /** Fire-and-forget email to the member that the certificate is ready. */
  notifyCertificateReady(request: CertificateRequest, certificateNumber: string | null): void {
    if (!request.member_email) return;
    void this.emailService.sendCertificateReadyEmail(
      request.member_email,
      request.member_full_name || 'Utilizator',
      certificateNumber
    ).catch(() => {
      logger.error('Certificate notification could not be sent');
    });
  }

  async notifyPublicRequest(
    request: CertificateRequest,
    status: 'issued' | 'rejected',
    reason?: string
  ): Promise<void> {
    try {
      if (!request.applicant_contact) return;
      const message = status === 'issued'
        ? `Cererea #${request.id} a fost aprobată, iar adeverința a fost emisă. Contactați secretariatul pentru detalii sau ridicare.`
        : `Cererea #${request.id} nu a putut fi aprobată. Motiv: ${reason || 'Contactați secretariatul pentru detalii.'}`;
      if (request.applicant_contact_method === 'email') {
        await this.emailService.sendPublicCertificateRequestUpdate(
          request.applicant_contact,
          request.id,
          status,
          reason
        );
      } else if (request.applicant_contact_method === 'phone') {
        const sent = await smsService.sendMessage(request.applicant_contact, message);
        if (!sent) {
          logger.warn('Public certificate request SMS notification was not delivered', {
            requestId: request.id,
          });
        }
      }
    } catch (error) {
      logger.warn('Public certificate request status notification failed', {
        requestId: request.id,
        errorType: error instanceof Error ? error.name : 'UnknownError',
      });
    }
  }
}
