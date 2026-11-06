import { Router } from 'express';
import { body } from 'express-validator';
import { AccountClaimController } from '../controllers/AccountClaimController';
import { validate } from '../middleware/validation';
import { publicRateLimit } from '../middleware/publicRateLimit';

const router = Router();
const accountClaimController = new AccountClaimController();

router.post(
  '/eligibility',
  publicRateLimit('account-claim-eligibility', 30, 15 * 60 * 1000),
  validate([
    body('verificationToken')
      .isString()
      .isLength({ min: 64, max: 64 })
      .matches(/^[0-9a-f]{64}$/i)
      .withMessage('Verificați din nou datele de contact.'),
  ]),
  accountClaimController.checkClaimEligibility
);

router.post(
  '/create',
  publicRateLimit('account-claim-create', 20, 60 * 60 * 1000),
  validate([
    body('verificationToken')
      .isString()
      .isLength({ min: 64, max: 64 })
      .matches(/^[0-9a-f]{64}$/i)
      .withMessage('Verificați din nou datele de contact.'),
    body('password')
      .isString()
      .isLength({ min: 8, max: 128 })
      .withMessage('Parola trebuie să aibă între 8 și 128 de caractere.'),
    body('email')
      .optional({ values: 'falsy' })
      .isString()
      .trim()
      .isEmail()
      .isLength({ max: 254 })
      .withMessage('Adresa de email nu este validă.'),
    body('gdprConsent.consentGiven')
      .isBoolean()
      .equals('true')
      .withMessage('Trebuie să acceptați Politica de Confidențialitate și Termenii și Condițiile.'),
    body('gdprConsent.privacyPolicyVersion')
      .isString()
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage('Versiunea Politicii de Confidențialitate este obligatorie.'),
    body('gdprConsent.termsVersion')
      .isString()
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage('Versiunea Termenilor și Condițiilor este obligatorie.'),
  ]),
  accountClaimController.createFromVerifiedContact
);

export default router;
