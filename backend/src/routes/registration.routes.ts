import { Router } from 'express';
import { body, query } from 'express-validator';
import { RegistrationController } from '../controllers/RegistrationController';
import { validate } from '../middleware/validation';
import { authenticate, authorize } from '../middleware/auth';
import { publicRateLimit } from '../middleware/publicRateLimit';
import { capTextFields } from '../middleware/capTextFields';

const router = Router();
const registrationController = new RegistrationController();

router.get(
  '/',
  authenticate,
  authorize('view_registrations'),
  validate([
    query('status')
      .optional()
      .isIn(['pending', 'approved', 'rejected'])
      .withMessage('Status invalid'),
  ]),
  registrationController.getAllRegistrations
);

router.get(
  '/:id',
  authenticate,
  authorize('view_registrations'),
  registrationController.getRegistrationById
);

router.post(
  '/',
  // Public: a few requests an hour per network, and no field longer than a real answer
  publicRateLimit('registration-request', 5, 60 * 60 * 1000),
  capTextFields(255, { first_name: 100, last_name: 100, notes: 2000, commitments_shown: 5000 }),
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
    body('gender')
      .isIn(['M', 'F'])
      .withMessage('Genul trebuie să fie M sau F'),
    body('email')
      .optional({ checkFalsy: true })
      .trim()
      .isEmail()
      .withMessage('Email invalid'),
    body('children')
      .optional()
      .isArray({ max: 15 })
      .withMessage('Lista copiilor nu este validă'),
  ]),
  registrationController.createRegistration
);

router.get(
  '/:id/pdf',
  authenticate,
  authorize('view_registrations'),
  registrationController.downloadRegistrationPdf
);

router.post(
  '/:id/approve',
  authenticate,
  authorize('approve_registrations'),
  registrationController.approveRegistration
);

router.post(
  '/:id/reject',
  authenticate,
  authorize('approve_registrations'),
  validate([
    body('reason')
      .trim()
      .notEmpty()
      .withMessage('Motivul respingerii este obligatoriu'),
  ]),
  registrationController.rejectRegistration
);

export default router;
