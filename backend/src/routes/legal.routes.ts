import { Router } from 'express';
import { body } from 'express-validator';
import { LegalDocumentController } from '../controllers/LegalDocumentController';
import { validate } from '../middleware/validation';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
const legalDocumentController = new LegalDocumentController();

// Public endpoints - no authentication required
router.get(
  '/privacy-policy',
  legalDocumentController.getPrivacyPolicy
);

router.get(
  '/terms-of-service',
  legalDocumentController.getTermsOfService
);

// Admin endpoints - authentication and authorization required
router.get(
  '/:type/versions',
  authenticate,
  authorize('manage_settings'),
  legalDocumentController.getAllVersions
);

router.post(
  '/:type',
  authenticate,
  authorize('manage_settings'),
  validate([
    body('version').trim().notEmpty().withMessage('Versiunea este obligatorie'),
    body('content').trim().notEmpty().withMessage('Conținutul este obligatoriu'),
    body('effectiveDate').isISO8601().withMessage('Data de intrare în vigoare invalidă'),
  ]),
  legalDocumentController.createDocument
);

router.put(
  '/document/:id',
  authenticate,
  authorize('manage_settings'),
  validate([
    body('content').trim().notEmpty().withMessage('Conținutul este obligatoriu'),
    body('effectiveDate').optional().isISO8601().withMessage('Data de intrare în vigoare invalidă'),
  ]),
  legalDocumentController.updateDocument
);

router.delete(
  '/document/:id',
  authenticate,
  authorize('manage_settings'),
  legalDocumentController.deleteDocument
);

export default router;
