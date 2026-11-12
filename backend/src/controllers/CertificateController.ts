import { Response } from 'express';
import { CertificateService } from '../services/CertificateService';
import { CertificateReissueService } from '../services/CertificateReissueService';
import { CertificateTemplateService } from '../services/CertificateTemplateService';
import { CertificateRequestTemplateService } from '../services/CertificateRequestTemplateService';
import { DRAFT_FIELD_NAMES, DraftFields } from '../services/CertificatePdfService';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { ForbiddenError, ValidationError } from '../utils/errors';
import { canViewAllCertificateRequests } from '../access/checks';

export class CertificateController {
  private certificateService: CertificateService;
  private reissueService: CertificateReissueService;
  private templateService = new CertificateTemplateService();
  private requestTemplateService = new CertificateRequestTemplateService();

  constructor() {
    this.certificateService = new CertificateService();
    this.reissueService = new CertificateReissueService();
  }

  // ===== CERTIFICATE REQUESTS (CERERI) =====

  getNextCertificateNumber = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const nextNumber = await this.certificateService.getNextCertificateNumber(parseInt(req.params.id));

      res.json({
        success: true,
        data: { nextNumber },
      });
    }
  );

  getDraft = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const fields: DraftFields = {};
      for (const name of DRAFT_FIELD_NAMES) {
        const value = req.query[name];
        if (typeof value === 'string') fields[name] = value;
      }
      const draft = await this.certificateService.getDraft(parseInt(req.params.id), fields);

      res.json({
        success: true,
        data: draft,
      });
    }
  );

  listTemplates = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      res.json({ success: true, data: await this.templateService.list() });
    }
  );

  saveTemplate = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      await this.templateService.save(req.params.type, req.body, req.user!.id);
      res.json({ success: true, message: 'Modelul a fost salvat', data: await this.templateService.list() });
    }
  );

  resetTemplate = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      await this.templateService.reset(req.params.type, req.user!.id);
      res.json({ success: true, message: 'Modelul a revenit la textul inițial', data: await this.templateService.list() });
    }
  );

  previewTemplate = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      res.json({ success: true, data: await this.templateService.preview(req.params.type, req.body.bodyHtml, req.body.gender) });
    }
  );

  listRequestTemplates = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      res.json({ success: true, data: await this.requestTemplateService.list() });
    }
  );

  saveRequestTemplate = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      await this.requestTemplateService.save(req.params.type, req.body, req.user!.id);
      res.json({ success: true, message: 'Modelul cererii a fost salvat', data: await this.requestTemplateService.list() });
    }
  );

  resetRequestTemplate = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      await this.requestTemplateService.reset(req.params.type, req.user!.id);
      res.json({ success: true, message: 'Modelul cererii a revenit la textul inițial', data: await this.requestTemplateService.list() });
    }
  );

  previewRequestTemplate = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      res.json({
        success: true,
        data: await this.requestTemplateService.preview(req.params.type, req.body.bodyHtml, req.body.gender),
      });
    }
  );

  requestCertificate = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { memberId, certificateType, additionalData } = req.body;
      const requestedBy = req.user!.id;
      await this.assertMemberAccess(req, memberId, 'Puteți cere o adeverință doar pentru dumneavoastră');

      const request = await this.certificateService.requestCertificate(
        memberId,
        certificateType,
        requestedBy,
        additionalData
      );

      res.status(201).json({
        success: true,
        message: 'Cerere de adeverință trimisă cu succes',
        data: request,
      });
    }
  );

  approveRequest = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      // The certificate number comes from the document registry; a client-sent number is ignored.
      const { updatedData, confirmPublicApplicant } = req.body;
      const approvedBy = req.user!.id;

      const result = await this.certificateService.approveRequest(
        parseInt(id),
        approvedBy,
        updatedData,
        confirmPublicApplicant === true
      );

      res.json({
        success: true,
        message: 'Cerere aprobată și adeverință emisă cu succes',
        data: result,
      });
    }
  );

  regenerateRequest = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const { updatedData } = req.body;
      const regeneratedBy = req.user!.id;

      const result = await this.certificateService.regenerateCertificate(
        parseInt(id),
        regeneratedBy,
        updatedData
      );

      res.json({
        success: true,
        message: 'Adeverință regenerată cu succes',
        data: result,
      });
    }
  );

  reissueCertificate = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const result = await this.reissueService.reissueCertificate(parseInt(req.params.id), req.user!.id);

      res.json({
        success: true,
        message: 'Adeverință emisă din nou cu număr nou',
        data: result,
      });
    }
  );

  rejectRequest = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const { rejectionReason } = req.body;
      const rejectedBy = req.user!.id;

      const request = await this.certificateService.rejectRequest(
        parseInt(id),
        rejectedBy,
        rejectionReason
      );

      res.json({
        success: true,
        message: 'Cerere respinsă',
        data: request,
      });
    }
  );

  deleteRequest = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;

      await this.certificateService.deleteRequest(
        parseInt(id),
        req.user!.id
      );

      res.json({
        success: true,
        message: 'Cererea și adeverința asociată au fost șterse cu succes',
      });
    }
  );

  getRequestById = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;

      const request = await this.certificateService.getRequestById(
        parseInt(id)
      );
      await this.assertRequestAccess(req, request.id);

      res.json({
        success: true,
        data: request,
      });
    }
  );

  getRequestWithCertificate = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;

      const request = await this.certificateService.getRequestWithCertificate(
        parseInt(id)
      );
      await this.assertRequestAccess(req, request.id);

      res.json({
        success: true,
        data: request,
      });
    }
  );

  private async assertRequestAccess(req: AuthenticatedRequest, requestId: number): Promise<void> {
    const canViewAll = canViewAllCertificateRequests(req.user!);
    if (canViewAll) return;

    const isOwner = await this.certificateService.isCertificateOwner(requestId, req.user!.id);
    if (!isOwner) throw new ForbiddenError('Nu aveți permisiunea de a vizualiza această cerere');
  }

  /** view_certificates is everyone's own-data permission: only certificate staff act on other members */
  private async assertMemberAccess(req: AuthenticatedRequest, memberId: number, message: string): Promise<void> {
    if (canViewAllCertificateRequests(req.user!)) return;
    if (!await this.certificateService.isOwnMember(memberId, req.user!.id)) throw new ForbiddenError(message);
  }

  getAllRequests = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { status, certificateType } = req.query;
      const userId = req.user!.id;

      // Check if user has admin/pastor/secretary role
      const canViewAll = canViewAllCertificateRequests(req.user!);

      let requests;

      if (canViewAll) {
        // Admin/pastor/secretary - show all requests
        requests = await this.certificateService.getAllRequests(
          status as 'pending' | 'approved' | 'rejected' | 'issued' | undefined,
          certificateType as string | undefined
        );
      } else {
        // Simple member - show only their own requests
        requests = await this.certificateService.getRequestsByUserId(
          userId,
          status as 'pending' | 'approved' | 'rejected' | 'issued' | undefined,
          certificateType as string | undefined
        );
      }

      res.json({
        success: true,
        data: requests,
      });
    }
  );

  getAllRequestsWithCertificates = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { status } = req.query;
      const userId = req.user!.id;

      // Check if user has admin/pastor/secretary role
      const canViewAll = canViewAllCertificateRequests(req.user!);

      let requests;

      if (canViewAll) {
        // Admin/pastor/secretary - show all requests with certificates
        requests = await this.certificateService.getAllRequestsWithCertificates(
          status as 'pending' | 'approved' | 'rejected' | 'issued' | undefined
        );
      } else {
        // Simple member - show only their own requests with certificates
        requests = await this.certificateService.getRequestsWithCertificatesByUserId(
          userId,
          status as 'pending' | 'approved' | 'rejected' | 'issued' | undefined
        );
      }

      res.json({
        success: true,
        data: requests,
      });
    }
  );

  // ===== ISSUED CERTIFICATES =====

  getCertificateById = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;

      const certificate = await this.certificateService.getCertificateById(
        parseInt(id)
      );
      await this.assertRequestAccess(req, certificate.request_id);

      res.json({
        success: true,
        data: certificate,
      });
    }
  );

  getAllCertificates = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const userId = req.user!.id;

      // Check if user has admin/pastor/secretary role
      const canViewAll = canViewAllCertificateRequests(req.user!);

      let certificates;

      if (canViewAll) {
        // Admin/pastor/secretary - show all certificates
        certificates = await this.certificateService.getAllCertificates();
      } else {
        // Simple member - show only their own certificates
        certificates = await this.certificateService.getCertificatesByUserId(userId);
      }

      res.json({
        success: true,
        data: certificates,
      });
    }
  );

  getMemberCertificates = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { memberId } = req.params;
      await this.assertMemberAccess(req, parseInt(memberId), 'Nu aveți permisiunea de a vedea adeverințele acestui membru');

      const certificates = await this.certificateService.getMemberCertificates(
        parseInt(memberId)
      );

      res.json({
        success: true,
        data: certificates,
      });
    }
  );

  downloadCertificate = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const userId = req.user!.id;

      const certificate = await this.certificateService.getCertificateById(
        parseInt(id)
      );

      // Check authorization: user must be certificate owner or have appropriate permissions
      const isOwner = await this.certificateService.isCertificateOwner(certificate.request_id, userId);
      // view_certificates is everyone's own-data permission, so it must not open other people's files.
      const hasAdminAccess = canViewAllCertificateRequests(req.user!);

      if (!isOwner && !hasAdminAccess) {
        throw new ValidationError('Nu aveți permisiunea de a descărca această adeverință');
      }

      // Stream the file
      const fileStream = await this.certificateService.streamCertificate(certificate);

      // Generate filename
      const filename = `adeverinta_${certificate.certificate_number || certificate.id}.pdf`;

      // Set headers for download
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);

      // Pipe the file stream to response
      fileStream.pipe(res);
    }
  );

  downloadRequest = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const userId = req.user!.id;

      const request = await this.certificateService.getRequestById(
        parseInt(id)
      );

      // Check authorization: user must be request owner or have appropriate permissions
      const isOwner = await this.certificateService.isCertificateOwner(request.id, userId);
      // view_certificates is everyone's own-data permission, so it must not open other people's files.
      const hasAdminAccess = canViewAllCertificateRequests(req.user!);

      if (!isOwner && !hasAdminAccess) {
        throw new ValidationError('Nu aveți permisiunea de a descărca această cerere');
      }

      // Stream the file
      const fileStream = await this.certificateService.streamRequestPdf(request);

      // Generate filename
      const filename = `cerere_${request.certificate_type}_${request.id}.pdf`;

      // Set headers for download
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);

      // Pipe the file stream to response
      fileStream.pipe(res);
    }
  );

}
