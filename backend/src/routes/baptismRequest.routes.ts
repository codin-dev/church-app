import { Router } from 'express';
import { body, query } from 'express-validator';
import { BaptismRequestController } from '../controllers/BaptismRequestController';
import { validate } from '../middleware/validation';
import { authenticate, authorize } from '../middleware/auth';
import { publicRateLimit } from '../middleware/publicRateLimit';
import { capTextFields } from '../middleware/capTextFields';
import { normalizePhoneNumber } from '../utils/phoneValidator';

const router = Router();
const baptismRequestController = new BaptismRequestController();

// Public endpoint - anyone can submit a baptism request
router.post(
  '/',
  // Public: a few requests an hour per network, and no field longer than a real answer
  publicRateLimit('baptism-request', 5, 60 * 60 * 1000),
  capTextFields(255, { first_name: 100, last_name: 100, residence_address: 500, notes: 2000 }),
  validate([
    body('first_name')
      .trim()
      .notEmpty()
      .withMessage('Prenumele este obligatoriu'),
    body('last_name')
      .trim()
      .notEmpty()
      .withMessage('Numele de familie este obligatoriu'),
    body('birth_date')
      .isISO8601()
      .withMessage('Data nașterii invalidă'),
    body('birth_place')
      .trim()
      .notEmpty()
      .withMessage('Localitatea nașterii este obligatorie'),
    body('birth_county')
      .trim()
      .notEmpty()
      .withMessage('Județul nașterii este obligatoriu'),
    body('residence_city')
      .trim()
      .notEmpty()
      .withMessage('Localitatea domiciliului este obligatorie'),
    body('residence_address')
      .trim()
      .notEmpty()
      .withMessage('Adresa domiciliului este obligatorie'),
    body('phone')
      .trim()
      .notEmpty()
      .withMessage('Numărul de telefon este obligatoriu')
      .bail()
      .custom((value: string) => normalizePhoneNumber(value) !== null)
      .withMessage('Număr de telefon invalid'),
    body('email')
      .optional({ checkFalsy: true })
      .trim()
      .isEmail()
      .withMessage('Email invalid'),
    body('baptism_date')
      .optional()
      .isISO8601()
      .withMessage('Data botezului invalidă'),
    body('gdpr_consent')
      .equals('true')
      .withMessage('Trebuie să acceptați procesarea datelor personale'),
  ]),
  baptismRequestController.createBaptismRequest
);

// Protected endpoints - require authentication and permissions
router.get(
  '/',
  authenticate,
  authorize('view_baptism_requests'),
  validate([
    query('status')
      .optional()
      .isIn(['pending', 'approved', 'rejected', 'completed'])
      .withMessage('Status invalid'),
  ]),
  baptismRequestController.getAllBaptismRequests
);

router.get(
  '/:id',
  authenticate,
  authorize('view_baptism_requests'),
  baptismRequestController.getBaptismRequestById
);

router.put(
  '/:id',
  authenticate,
  authorize('manage_baptism_requests'),
  validate([
    body('first_name')
      .optional()
      .trim()
      .notEmpty()
      .withMessage('Prenumele nu poate fi gol'),
    body('last_name')
      .optional()
      .trim()
      .notEmpty()
      .withMessage('Numele de familie nu poate fi gol'),
    body('birth_date')
      .optional()
      .isISO8601()
      .withMessage('Data nașterii invalidă'),
    body('birth_place')
      .optional()
      .trim()
      .notEmpty()
      .withMessage('Localitatea nașterii nu poate fi goală'),
    body('birth_county')
      .optional()
      .trim()
      .notEmpty()
      .withMessage('Județul nașterii nu poate fi gol'),
    body('residence_city')
      .optional()
      .trim()
      .notEmpty()
      .withMessage('Localitatea domiciliului nu poate fi goală'),
    body('residence_address')
      .optional()
      .trim()
      .notEmpty()
      .withMessage('Adresa domiciliului nu poate fi goală'),
    body('phone')
      .optional()
      .trim()
      .notEmpty()
      .withMessage('Numărul de telefon nu poate fi gol'),
    body('email')
      .optional()
      .isEmail()
      .withMessage('Email invalid'),
    body('baptism_date')
      .optional()
      .isISO8601()
      .withMessage('Data botezului invalidă'),
  ]),
  baptismRequestController.updateBaptismRequest
);

router.post(
  '/:id/approve',
  authenticate,
  authorize('approve_baptism_requests'),
  baptismRequestController.approveBaptismRequest
);

router.post(
  '/:id/reject',
  authenticate,
  authorize('approve_baptism_requests'),
  validate([
    body('reason')
      .trim()
      .notEmpty()
      .withMessage('Motivul respingerii este obligatoriu'),
  ]),
  baptismRequestController.rejectBaptismRequest
);

router.post(
  '/:id/complete',
  authenticate,
  authorize('manage_baptism_requests'),
  baptismRequestController.completeBaptismRequest
);

router.delete(
  '/:id',
  authenticate,
  authorize('manage_baptism_requests'),
  baptismRequestController.deleteBaptismRequest
);

router.get(
  '/:id/download-pdf',
  authenticate,
  authorize('view_baptism_requests'),
  baptismRequestController.downloadBaptismRequestPdf
);

export default router;
