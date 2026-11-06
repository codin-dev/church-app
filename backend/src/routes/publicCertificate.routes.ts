import { Router } from 'express';
import { body } from 'express-validator';
import { PublicCertificateController } from '../controllers/PublicCertificateController';
import { validate } from '../middleware/validation';
import { publicRateLimit } from '../middleware/publicRateLimit';

const router = Router();
const controller = new PublicCertificateController();

router.post(
  '/verification',
  // Per network: a church Wi-Fi is one address for everyone. Each contact and each code
  // has its own, tighter limits in the service.
  publicRateLimit('certificate-verification', 30, 15 * 60 * 1000),
  validate([
    body('channel').isIn(['email', 'phone']).withMessage('Alegeți emailul sau telefonul.'),
    body('contact').isString().trim().isLength({ min: 5, max: 254 })
      .withMessage('Introduceți o adresă de email sau un număr de telefon valid.'),
    body('purpose').optional().isIn(['certificate', 'account_claim'])
      .withMessage('Scopul verificării nu este valid.'),
  ]),
  controller.sendVerificationCode
);

router.post(
  '/verification/confirm',
  publicRateLimit('certificate-verification-confirm', 30, 15 * 60 * 1000),
  validate([
    body('challengeId').isUUID().withMessage('Solicitați un cod nou.'),
    body('code').isString().matches(/^\d{6}$/).withMessage('Codul trebuie să conțină 6 cifre.'),
  ]),
  controller.verifyCode
);

router.post(
  '/requests/school-prefill',
  publicRateLimit('certificate-school-prefill', 30, 15 * 60 * 1000),
  validate([
    body('verificationToken').isString().isLength({ min: 64, max: 64 })
      .matches(/^[0-9a-f]{64}$/i).withMessage('Verificați din nou datele de contact.'),
    body('childName').isString().trim().isLength({ min: 2, max: 255 })
      .withMessage('Introduceți numele copilului.'),
  ]),
  controller.getSchoolPrefill
);

router.post(
  '/requests',
  publicRateLimit('certificate-request-submit', 10, 60 * 60 * 1000),
  validate([
    body('verificationToken').isString().isLength({ min: 64, max: 64 })
      .matches(/^[0-9a-f]{64}$/i).withMessage('Verificați din nou datele de contact.'),
    body('certificateType').isIn(['sunday_school', 'sunday_school_initial'])
      .withMessage('Alegeți un tip de adeverință disponibil.'),
    body('applicantName').optional({ values: 'falsy' }).isString().trim().isLength({ min: 2, max: 255 })
      .withMessage('Numele părintelui sau tutorelui nu este valid.'),
    // Several children (siblings) in `children`, or the original single-child fields.
    body('children').optional().isArray({ min: 1, max: 5 })
      .withMessage('Adăugați între 1 și 5 copii într-o cerere.'),
    body('children.*.childName').isString().trim().isLength({ min: 2, max: 255 })
      .withMessage('Introduceți numele și prenumele fiecărui copil.'),
    body('children.*.schoolName').isString().trim().isLength({ min: 2, max: 255 })
      .withMessage('Introduceți numele școlii pentru fiecare copil.'),
    body('children.*.className').isString().trim().isLength({ min: 1, max: 255 })
      .withMessage('Introduceți clasa fiecărui copil.'),
    body('children.*.grades').optional().isArray({ max: 30 }).withMessage('Lista notelor nu este validă.'),
    body('children.*.grades.*.date').isISO8601({ strict: true, strictSeparator: true })
      .withMessage('Alegeți o dată validă pentru fiecare notă.'),
    body('children.*.grades.*.grade').isString().trim().isLength({ min: 1, max: 20 })
      .withMessage('Introduceți valoarea fiecărei note.'),
    body('childName').if(body('children').not().exists()).isString().trim().isLength({ min: 2, max: 255 })
      .withMessage('Introduceți numele și prenumele copilului.'),
    body('schoolName').if(body('children').not().exists()).isString().trim().isLength({ min: 2, max: 255 })
      .withMessage('Introduceți numele școlii.'),
    body('className').if(body('children').not().exists()).isString().trim().isLength({ min: 1, max: 255 })
      .withMessage('Introduceți clasa copilului.'),
    body('grades').optional().isArray({ max: 30 }).withMessage('Lista notelor nu este validă.'),
    body('grades.*.date').if((_value, { req }) => Array.isArray(req.body.grades)).isISO8601({ strict: true, strictSeparator: true })
      .withMessage('Alegeți o dată validă pentru fiecare notă.'),
    body('grades.*.grade').if((_value, { req }) => Array.isArray(req.body.grades)).isString().trim().isLength({ min: 1, max: 20 })
      .withMessage('Introduceți valoarea fiecărei note.'),
    body('privacyNoticeAccepted').isBoolean().equals('true')
      .withMessage('Confirmați informarea privind datele personale.'),
  ]),
  controller.submitRequest
);

export default router;
