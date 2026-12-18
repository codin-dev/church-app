import { filterBody } from '../middleware/filterBody';
import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { CertificateController } from '../controllers/CertificateController';
import { validate } from '../middleware/validation';
import { authenticate, authorize } from '../middleware/auth';
import publicCertificateRoutes from './publicCertificate.routes';

const router = Router();
const certificateController = new CertificateController();

router.use('/public', publicCertificateRoutes);

// ===== CERTIFICATE REQUESTS (CERERI) =====

// Number the request's certificate will get from the document registry (shown in the approval dialog)
router.get(
  '/requests/:id/next-number',
  authenticate,
  authorize('approve_certificates'),
  validate([
    param('id')
      .isInt({ min: 1 })
      .withMessage('ID cerere invalid'),
  ]),
  certificateController.getNextCertificateNumber
);

// Header, signatures and editable text of a certificate (shown in the approval dialog)
router.get(
  '/requests/:id/draft',
  authenticate,
  authorize('approve_certificates'),
  validate([
    param('id')
      .isInt({ min: 1 })
      .withMessage('ID cerere invalid'),
    query(['transferToChurch', 'childName', 'schoolName', 'className'])
      .optional()
      .isString()
      .isLength({ max: 300 })
      .withMessage('Text prea lung'),
    query('gender')
      .optional()
      .isIn(['M', 'F'])
      .withMessage('Gen invalid'),
  ]),
  certificateController.getDraft
);

// ===== CERTIFICATE TEMPLATES (Setări → Modele adeverințe) =====

const templateType = param('type')
  .isIn(['transfer', 'membership', 'sunday_school', 'sunday_school_initial'])
  .withMessage('Tip de adeverință necunoscut');

// Title, men's and women's text and signatures of each certificate type, with the fields they can use
router.get(
  '/templates',
  authenticate,
  authorize('approve_certificates'),
  certificateController.listTemplates
);

router.put(
  '/templates/:type',
  authenticate,
  authorize('approve_certificates'),
  validate([
    templateType,
    body('title').isString().trim().isLength({ min: 1, max: 200 }).withMessage('Titlul este obligatoriu'),
    body(['bodyMale', 'bodyFemale']).isString().isLength({ min: 1, max: 50000 }).withMessage('Textul lipsește sau este prea lung'),
    body(['signPastor', 'signSecretary']).isBoolean().withMessage('Semnăturile sunt invalide'),
    body('showStamp').optional().isBoolean().withMessage('Locul pentru ștampilă este invalid'),
  ]),
  certificateController.saveTemplate
);

// Back to the text shipped with the app
router.post(
  '/templates/:type/reset',
  authenticate,
  authorize('approve_certificates'),
  validate([templateType]),
  certificateController.resetTemplate
);

// An unsaved text filled with sample data
router.post(
  '/templates/:type/preview',
  authenticate,
  authorize('approve_certificates'),
  validate([
    templateType,
    body('bodyHtml').isString().isLength({ max: 50000 }).withMessage('Textul este prea lung'),
    body('gender').optional().isIn(['M', 'F']).withMessage('Gen invalid'),
  ]),
  certificateController.previewTemplate
);

// ===== REQUEST TEMPLATES: the request a member signs, next to each certificate's template =====

router.get(
  '/request-templates',
  authenticate,
  authorize('approve_certificates'),
  certificateController.listRequestTemplates
);

router.put(
  '/request-templates/:type',
  authenticate,
  authorize('approve_certificates'),
  validate([
    templateType,
    body(['bodyMale', 'bodyFemale']).isString().isLength({ min: 1, max: 50000 }).withMessage('Textul lipsește sau este prea lung'),
  ]),
  certificateController.saveRequestTemplate
);

router.post(
  '/request-templates/:type/reset',
  authenticate,
  authorize('approve_certificates'),
  validate([templateType]),
  certificateController.resetRequestTemplate
);

router.post(
  '/request-templates/:type/preview',
  authenticate,
  authorize('approve_certificates'),
  validate([
    templateType,
    body('bodyHtml').isString().isLength({ max: 50000 }).withMessage('Textul este prea lung'),
    body('gender').optional().isIn(['M', 'F']).withMessage('Gen invalid'),
  ]),
  certificateController.previewRequestTemplate
);

// Get all requests (admin sees all, members see their own)
const getAllRequestsHandlers = [
  authenticate,
  filterBody('status'),
  validate([
    body('status')
      .optional()
      .isIn(['pending', 'approved', 'rejected', 'issued'])
      .withMessage('Status invalid'),
    body('certificateType')
      .optional()
      .isIn(['membership', 'transfer', 'sunday_school', 'sunday_school_initial'])
      .withMessage('Tip certificat invalid'),
  ]),
  certificateController.getAllRequests
];
router.get('/requests', ...getAllRequestsHandlers);
router.post('/requests/search', ...getAllRequestsHandlers);

// Get all requests with certificate details (admin sees all, members see their own)
router.get(
  '/requests/with-certificates',
  authenticate,
  validate([
    query('status')
      .optional()
      .isIn(['pending', 'approved', 'rejected', 'issued'])
      .withMessage('Status invalid'),
  ]),
  certificateController.getAllRequestsWithCertificates
);

// Get a single request by ID
router.get(
  '/requests/:id',
  authenticate,
  certificateController.getRequestById
);

// Get a single request with certificate details
router.get(
  '/requests/:id/with-certificate',
  authenticate,
  certificateController.getRequestWithCertificate
);

// Download request PDF (for transfer_request, this downloads the request document)
router.get(
  '/requests/:id/download',
  authenticate,
  certificateController.downloadRequest
);

// Create a new certificate request
router.post(
  '/requests',
  authenticate,
  validate([
    body('memberId')
      .isInt()
      .withMessage('ID membru invalid'),
    body('certificateType')
      .isIn(['membership', 'transfer', 'sunday_school', 'sunday_school_initial'])
      .withMessage('Tip certificat invalid'),
    body('additionalData')
      .optional()
      .isObject()
      .withMessage('Date adiționale invalide'),
  ]),
  certificateController.requestCertificate
);

// Approve a request (also generates PDF and creates certificate)
router.post(
  '/requests/:id/approve',
  authenticate,
  authorize('approve_certificates'),
  certificateController.approveRequest
);

// Regenerate an already-issued certificate (keeps same number, updates PDF)
router.post(
  '/requests/:id/regenerate',
  authenticate,
  authorize('approve_certificates'),
  certificateController.regenerateRequest
);

// Re-issue a certificate whose number was cancelled: new registry number, new PDF
router.post(
  '/:id/reissue',
  authenticate,
  authorize('approve_certificates'),
  validate([
    param('id')
      .isInt({ min: 1 })
      .withMessage('ID adeverință invalid'),
  ]),
  certificateController.reissueCertificate
);

// Reject a request
router.post(
  '/requests/:id/reject',
  authenticate,
  authorize('approve_certificates'),
  validate([
    body('rejectionReason')
      .isString()
      .trim()
      .isLength({ min: 5 })
      .withMessage('Motivul respingerii trebuie să conțină cel puțin 5 caractere'),
  ]),
  certificateController.rejectRequest
);

// Delete a request and its issued certificate, if one exists
router.delete(
  '/requests/:id',
  authenticate,
  authorize('approve_certificates'),
  validate([
    param('id')
      .isInt({ min: 1 })
      .withMessage('ID cerere invalid'),
  ]),
  certificateController.deleteRequest
);

// ===== ISSUED CERTIFICATES =====

// Get all issued certificates (admin sees all, members see their own)
router.get(
  '/issued',
  authenticate,
  certificateController.getAllCertificates
);

// Get a specific issued certificate by ID
router.get(
  '/issued/:id',
  authenticate,
  certificateController.getCertificateById
);

// Download a certificate (protected)
router.get(
  '/issued/:id/download',
  authenticate,
  certificateController.downloadCertificate
);

// Get all certificates for a specific member
router.get(
  '/issued/member/:memberId',
  authenticate,
  authorize('view_certificates'),
  certificateController.getMemberCertificates
);

export default router;
