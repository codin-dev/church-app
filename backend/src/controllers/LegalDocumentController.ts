import { Response } from 'express';
import { LegalDocumentService } from '../services/LegalDocumentService';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';

export class LegalDocumentController {
  private legalDocumentService: LegalDocumentService;

  constructor() {
    this.legalDocumentService = new LegalDocumentService();
  }

  /**
   * GET /api/v1/legal/privacy-policy
   * Get current privacy policy
   */
  getPrivacyPolicy = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const document = await this.legalDocumentService.getCurrentDocument('privacy_policy');

      res.json({
        success: true,
        data: document,
      });
    }
  );

  /**
   * GET /api/v1/legal/terms-of-service
   * Get current terms of service
   */
  getTermsOfService = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const document = await this.legalDocumentService.getCurrentDocument('terms_of_service');

      res.json({
        success: true,
        data: document,
      });
    }
  );

  /**
   * GET /api/v1/legal/:type/versions
   * Get all versions of a document type (admin only)
   */
  getAllVersions = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { type } = req.params;

      if (type !== 'privacy_policy' && type !== 'terms_of_service') {
        res.status(400).json({
          success: false,
          message: 'Tip document invalid',
        });
        return;
      }

      const documents = await this.legalDocumentService.getAllVersions(type);

      res.json({
        success: true,
        data: documents,
      });
    }
  );

  /**
   * POST /api/v1/legal/:type
   * Create new version of a document (admin only)
   */
  createDocument = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { type } = req.params;
      const { version, content, effectiveDate } = req.body;
      const userId = req.user!.id;

      if (type !== 'privacy_policy' && type !== 'terms_of_service') {
        res.status(400).json({
          success: false,
          message: 'Tip document invalid',
        });
        return;
      }

      const document = await this.legalDocumentService.createDocument(
        type,
        version,
        content,
        new Date(effectiveDate),
        userId
      );

      res.status(201).json({
        success: true,
        message: 'Document creat cu succes',
        data: document,
      });
    }
  );

  /**
   * PUT /api/v1/legal/document/:id
   * Update a legal document (admin only, only before effective date)
   */
  updateDocument = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const { content, effectiveDate } = req.body;

      const document = await this.legalDocumentService.updateDocument(
        parseInt(id, 10),
        content,
        effectiveDate ? new Date(effectiveDate) : undefined
      );

      res.json({
        success: true,
        message: 'Document actualizat cu succes',
        data: document,
      });
    }
  );

  /**
   * DELETE /api/v1/legal/document/:id
   * Delete a legal document (admin only, only before effective date)
   */
  deleteDocument = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;

      await this.legalDocumentService.deleteDocument(parseInt(id, 10));

      res.json({
        success: true,
        message: 'Document șters cu succes',
      });
    }
  );
}
