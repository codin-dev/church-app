import { Router } from 'express';
import { body, param, query } from 'express-validator';
import multer from 'multer';
import { DocumentController } from '../controllers/DocumentController';
import { validate } from '../middleware/validation';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
const documentController = new DocumentController();

// Configure multer for file uploads (memory storage)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024, // 20MB hard limit (actual limit from settings)
  },
});

// Upload document for a member (admin/pastor/secretary only)
router.post(
  '/members/:memberId/documents',
  authenticate,
  authorize('manage_documents'),
  upload.single('file'),
  validate([
    param('memberId').isInt().withMessage('ID membru invalid'),
    body('category')
      .isIn(['acte_identitate', 'adeverinte', 'alte_documente'])
      .withMessage('Categorie invalidă'),
    body('description').optional().isString().withMessage('Descriere invalidă'),
  ]),
  documentController.uploadDocument
);

// Get all documents for a member
router.get(
  '/members/:memberId/documents',
  authenticate,
  validate([
    param('memberId').isInt().withMessage('ID membru invalid'),
    query('category')
      .optional()
      .isIn(['acte_identitate', 'adeverinte', 'alte_documente'])
      .withMessage('Categorie invalidă'),
  ]),
  documentController.getMemberDocuments
);

// Get member document stats
router.get(
  '/members/:memberId/documents/stats',
  authenticate,
  authorize('manage_documents'),
  validate([param('memberId').isInt().withMessage('ID membru invalid')]),
  documentController.getMemberDocumentStats
);

// Get my documents (for regular members)
router.get(
  '/my-documents',
  authenticate,
  documentController.getMyDocuments
);

// Get a specific document
router.get(
  '/documents/:id',
  authenticate,
  validate([param('id').isInt().withMessage('ID document invalid')]),
  documentController.getDocument
);

// Download a document (protected)
router.get(
  '/documents/:id/download',
  authenticate,
  validate([param('id').isInt().withMessage('ID document invalid')]),
  documentController.downloadDocument
);

// Delete a document (admin/pastor/secretary only)
router.delete(
  '/documents/:id',
  authenticate,
  authorize('manage_documents'),
  validate([param('id').isInt().withMessage('ID document invalid')]),
  documentController.deleteDocument
);

// Update document description (admin/pastor/secretary only)
router.patch(
  '/documents/:id/description',
  authenticate,
  authorize('manage_documents'),
  validate([
    param('id').isInt().withMessage('ID document invalid'),
    body('description')
      .isString()
      .trim()
      .isLength({ min: 1 })
      .withMessage('Descrierea este obligatorie'),
  ]),
  documentController.updateDescription
);

export default router;
