import { inTransaction } from '../access/transaction';
import { notifyApprovers, notifyApplicant } from './approvalNotifier';
import {
  CertificateRepository,
  CertificateRequest,
  Certificate,
  CertificateRequestWithCertificate,
} from '../repositories/CertificateRepository';
import { MemberRepository } from '../repositories/MemberRepository';
import { CertificateIssueService } from './CertificateIssueService';
import { CertificateDraft, CertificatePdfService, DraftFields } from './CertificatePdfService';
import { CERTIFICATE_TYPES } from './certificateRegistry';
import { deleteUploadedCertificateFile, streamCertificateFile, streamRequestFile } from './certificateFiles';
import { NotFoundError, ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';
import path from 'path';
import type * as fsSync from 'fs';

const logger = new Logger('CertificateService');

/**
 * Facade for certificate requests and issued certificates: intake, listing, ownership and files here;
 * registry decisions (approve, reject, regenerate) in CertificateIssueService, PDFs in CertificatePdfService.
 */
export class CertificateService {
  private certificateRepository: CertificateRepository;
  private memberRepository: MemberRepository;
  private issueService: CertificateIssueService;
  private pdfService: CertificatePdfService;

  constructor() {
    this.certificateRepository = new CertificateRepository();
    this.memberRepository = new MemberRepository();
    this.issueService = new CertificateIssueService();
    this.pdfService = new CertificatePdfService();
  }

  // ===== CERTIFICATE REQUESTS =====

  /** Number the request's certificate should get: the request takes next_number first, unless it already has one. */
  getNextCertificateNumber(requestId: number): Promise<string> {
    return this.issueService.getNextCertificateNumber(requestId);
  }

  /** Text and layout the certificate editor starts from, filled from the fields typed so far. */
  async getDraft(requestId: number, fields: DraftFields): Promise<CertificateDraft> {
    const request = await this.getRequestById(requestId);
    // An issued certificate keeps the date it was issued with; a new one is dated today.
    const certificate = request.status === 'issued'
      ? await this.certificateRepository.findCertificateByRequestId(requestId)
      : null;
    const issuedOn = certificate ? new Date(certificate.issued_at) : new Date();
    return this.pdfService.getDraft(request, fields, issuedOn);
  }

  async requestCertificate(
    memberId: number,
    certificateType: string,
    requestedBy: number | null,
    additionalData?: Record<string, unknown>
  ): Promise<CertificateRequest> {
    if (!CERTIFICATE_TYPES.includes(certificateType)) {
      throw new ValidationError(
        `Tip de adeverință invalid. Tipuri valide: ${CERTIFICATE_TYPES.join(', ')}`
      );
    }

    const member = await this.memberRepository.findById(memberId);
    if (!member) {
      throw new NotFoundError('Membrul nu a fost găsit');
    }

    const notes = additionalData
      ? JSON.stringify(additionalData)
      : undefined;

    const request = await inTransaction(async () => {
      const request = await this.certificateRepository.createRequest(
        memberId,
        certificateType,
        requestedBy,
        notes
      );

      logger.info('Certificate request created', {
        requestId: request.id,
        memberId,
        type: certificateType,
      });
      await notifyApprovers('certificate');
      await notifyApplicant({ form: 'certificate', userId: requestedBy }, 'received');

      return request;
    });
    // Generate the request PDF immediately for ALL certificate types
    try {
      const memberData = {
        id: member.id,
        full_name: member.full_name,
        email: member.email,
        phone_number: member.phone_number,
        birth_date: member.birth_date,
        gender: member.gender,
        address_city: member.address_city,
        address_street: member.address_street,
        address_street_no: member.address_street_no,
        baptism_date: member.baptism_date,
        baptism_church: member.baptism_church,
        baptised_by: member.baptised_by,
        member_since: member.member_since,
        member_method: member.member_method,
      };

      const requestPdfPath = await this.pdfService.generateRequestPDF(request, memberData);

      // Convert file system path to web URL path
      const fileName = path.basename(requestPdfPath);
      const webPath = `/uploads/certificates/${fileName}`;

      // Save the request PDF path
      await this.certificateRepository.updateRequestFilePath(request.id, webPath);
      request.request_file_path = webPath;

      logger.info('Request PDF generated', {
        requestId: request.id,
        type: certificateType,
        filePath: webPath,
      });
    } catch (error) {
      logger.error('Failed to generate request PDF', error as Error);
      // Don't fail the request creation if PDF generation fails
    }

    return request;
  }

  approveRequest(
    id: number,
    approvedBy: number,
    updatedData?: Record<string, unknown>,
    confirmPublicApplicant = false
  ): Promise<{ request: CertificateRequest; certificate: Certificate }> {
    return this.issueService.approveRequest(id, approvedBy, updatedData, confirmPublicApplicant);
  }

  regenerateCertificate(
    requestId: number,
    regeneratedBy: number,
    updatedData?: Record<string, unknown>
  ): Promise<{ request: CertificateRequest; certificate: Certificate }> {
    return this.issueService.regenerateCertificate(requestId, regeneratedBy, updatedData);
  }

  rejectRequest(id: number, rejectedBy: number, rejectionReason: string): Promise<CertificateRequest> {
    return this.issueService.rejectRequest(id, rejectedBy, rejectionReason);
  }

  async deleteRequest(id: number, deletedBy: number): Promise<void> {
    const request = await this.certificateRepository.findRequestById(id);
    if (!request) {
      throw new NotFoundError('Cererea nu a fost găsită');
    }

    const certificate = await this.certificateRepository.findCertificateByRequestId(id);

    await Promise.all([
      deleteUploadedCertificateFile(request.request_file_path),
      deleteUploadedCertificateFile(certificate?.file_path),
    ]);
    await this.certificateRepository.deleteRequest(id);

    logger.info('Certificate request deleted', {
      requestId: id,
      certificateId: certificate?.id,
      deletedBy,
    });
  }

  async getRequestById(id: number): Promise<CertificateRequest> {
    const request = await this.certificateRepository.findRequestById(id);

    if (!request) {
      throw new NotFoundError('Cererea nu a fost găsită');
    }

    return request;
  }

  async getRequestWithCertificate(id: number): Promise<CertificateRequestWithCertificate> {
    const request = await this.certificateRepository.findRequestWithCertificate(id);

    if (!request) {
      throw new NotFoundError('Cererea nu a fost găsită');
    }

    return request;
  }

  async getAllRequests(
    status?: 'pending' | 'approved' | 'rejected' | 'issued',
    certificateType?: string
  ): Promise<CertificateRequest[]> {
    return this.certificateRepository.findAllRequests(status, certificateType);
  }

  async getAllRequestsWithCertificates(
    status?: 'pending' | 'approved' | 'rejected' | 'issued'
  ): Promise<CertificateRequestWithCertificate[]> {
    return this.certificateRepository.findAllRequestsWithCertificates(status);
  }

  async getMemberRequests(memberId: number): Promise<CertificateRequest[]> {
    return this.certificateRepository.findRequestsByMemberId(memberId);
  }

  async getRequestsByUserId(
    userId: number,
    status?: 'pending' | 'approved' | 'rejected' | 'issued',
    certificateType?: string
  ): Promise<CertificateRequest[]> {
    // Get member_id from user_id
    const member = await this.memberRepository.findByUserId(userId);

    if (!member) {
      // User is not linked to any member, return empty array
      return [];
    }

    return this.certificateRepository.findRequestsByMemberId(member.id, status, certificateType);
  }

  async getRequestsWithCertificatesByUserId(
    userId: number,
    status?: 'pending' | 'approved' | 'rejected' | 'issued'
  ): Promise<CertificateRequestWithCertificate[]> {
    // Get member_id from user_id
    const member = await this.memberRepository.findByUserId(userId);

    if (!member) {
      // User is not linked to any member, return empty array
      return [];
    }

    return this.certificateRepository.findRequestsWithCertificatesByMemberId(member.id, status);
  }

  // ===== ISSUED CERTIFICATES =====

  async getCertificateById(id: number): Promise<Certificate> {
    const certificate = await this.certificateRepository.findCertificateById(id);

    if (!certificate) {
      throw new NotFoundError('Adeverința nu a fost găsită');
    }

    return certificate;
  }

  async getAllCertificates(): Promise<Certificate[]> {
    return this.certificateRepository.findAllCertificates();
  }

  async getMemberCertificates(memberId: number): Promise<Certificate[]> {
    return this.certificateRepository.findCertificatesByMemberId(memberId);
  }

  async getCertificatesByUserId(userId: number): Promise<Certificate[]> {
    // Get member_id from user_id
    const member = await this.memberRepository.findByUserId(userId);

    if (!member) {
      // User is not linked to any member, return empty array
      return [];
    }

    return this.certificateRepository.findCertificatesByMemberId(member.id);
  }

  /** Whether the member record is the account's own */
  async isOwnMember(memberId: number, userId: number): Promise<boolean> {
    const member = await this.memberRepository.findByUserId(userId);
    return member !== null && member !== undefined && member.id === memberId;
  }

  async isCertificateOwner(requestId: number, userId: number): Promise<boolean> {
    // Get the request to find which member it belongs to
    const request = await this.certificateRepository.findRequestById(requestId);

    if (!request || !request.member_id) {
      return false;
    }

    // Get member_id from user_id
    const member = await this.memberRepository.findByUserId(userId);

    if (!member) {
      return false;
    }

    return member.id === request.member_id;
  }


  streamCertificate(certificate: Certificate): fsSync.ReadStream {
    return streamCertificateFile(certificate);
  }

  streamRequestPdf(request: CertificateRequest): fsSync.ReadStream {
    return streamRequestFile(request);
  }
}
