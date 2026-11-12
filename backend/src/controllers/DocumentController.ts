import { Response } from 'express';
import { DocumentService } from '../services/DocumentService';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { ForbiddenError, ValidationError } from '../utils/errors';
import { DocumentCategory } from '../types';
import { hasPermission } from '../access/checks';

export class DocumentController {
  private documentService: DocumentService;

  constructor() {
    this.documentService = new DocumentService();
  }

  uploadDocument = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { memberId } = req.params;
      const { category, description } = req.body;
      const uploadedBy = req.user!.id;

      if (!req.file) {
        throw new ValidationError('Niciun fișier nu a fost încărcat');
      }

      if (!category || !['acte_identitate', 'adeverinte', 'alte_documente'].includes(category)) {
        throw new ValidationError('Categorie invalidă');
      }

      const document = await this.documentService.uploadDocument(
        parseInt(memberId),
        req.file,
        category as DocumentCategory,
        description,
        uploadedBy
      );

      // Get URL for the document
      const documentUrl = await this.documentService.getDocumentUrl(document);

      res.status(201).json({
        success: true,
        message: 'Document încărcat cu succes',
        data: {
          ...document,
          url: documentUrl,
        },
      });
    }
  );

  getMemberDocuments = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { memberId } = req.params;
      const { category } = req.query;
      await this.assertMayRead(req, parseInt(memberId));

      let documents;

      if (category) {
        documents = await this.documentService.getMemberDocumentsByCategory(
          parseInt(memberId),
          category as DocumentCategory
        );
      } else {
        documents = await this.documentService.getMemberDocuments(parseInt(memberId));
      }

      // Add URLs to documents
      const documentsWithUrls = await Promise.all(
        documents.map(async (doc) => ({
          ...doc,
          url: await this.documentService.getDocumentUrl(doc),
        }))
      );

      res.json({
        success: true,
        data: documentsWithUrls,
      });
    }
  );

  /** A member's documents (even their names and categories) are for that member and for manage_documents only, as the download */
  private async assertMayRead(req: AuthenticatedRequest, memberId: number): Promise<void> {
    if (hasPermission(req.user!, 'manage_documents')) return;
    if (await this.documentService.isDocumentOwner(memberId, req.user!.id)) return;
    throw new ForbiddenError('Nu aveți permisiunea de a vedea documentele acestui membru');
  }

  getMyDocuments = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const userId = req.user!.id;

      // Get member_id from user
      const { rows } = await require('../config/database').pool.query(
        'SELECT member_id FROM users WHERE id = $1',
        [userId]
      );

      if (!rows[0] || !rows[0].member_id) {
        res.json({
          success: true,
          data: [],
        });
        return;
      }

      const memberId = rows[0].member_id;
      const documents = await this.documentService.getMemberDocuments(memberId);

      // Add URLs to documents
      const documentsWithUrls = await Promise.all(
        documents.map(async (doc) => ({
          ...doc,
          url: await this.documentService.getDocumentUrl(doc),
        }))
      );

      res.json({
        success: true,
        data: documentsWithUrls,
      });
    }
  );

  getDocument = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;

      const document = await this.documentService.getDocument(parseInt(id));
      await this.assertMayRead(req, document.member_id);
      const documentUrl = await this.documentService.getDocumentUrl(document);

      res.json({
        success: true,
        data: {
          ...document,
          url: documentUrl,
        },
      });
    }
  );

  downloadDocument = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const userId = req.user!.id;

      const document = await this.documentService.getDocument(parseInt(id));

      // Check authorization: user must be document owner or have manage_documents permission
      const isOwner = await this.documentService.isDocumentOwner(document.member_id, userId);
      const hasAdminAccess = hasPermission(req.user!, 'manage_documents');

      if (!isOwner && !hasAdminAccess) {
        throw new ValidationError('Nu aveți permisiunea de a descărca acest document');
      }

      // Stream the file
      const fileStream = await this.documentService.streamDocument(document);

      // Set headers for download
      res.setHeader('Content-Type', document.file_type);
      res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(document.original_name)}"`);
      res.setHeader('Content-Length', document.file_size);

      // Pipe the file stream to response
      fileStream.pipe(res);
    }
  );

  deleteDocument = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;

      await this.documentService.deleteDocument(parseInt(id));

      res.json({
        success: true,
        message: 'Document șters cu succes',
      });
    }
  );

  updateDescription = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const { description } = req.body;

      if (!description || description.trim().length === 0) {
        throw new ValidationError('Descrierea este obligatorie');
      }

      const document = await this.documentService.updateDescription(
        parseInt(id),
        description
      );

      const documentUrl = await this.documentService.getDocumentUrl(document);

      res.json({
        success: true,
        message: 'Descriere actualizată cu succes',
        data: {
          ...document,
          url: documentUrl,
        },
      });
    }
  );

  getMemberDocumentStats = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { memberId } = req.params;

      const stats = await this.documentService.getMemberDocumentStats(
        parseInt(memberId)
      );

      res.json({
        success: true,
        data: stats,
      });
    }
  );
}
