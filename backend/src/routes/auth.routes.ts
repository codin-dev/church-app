import { Router } from 'express';
import { body } from 'express-validator';
import { AuthController } from '../controllers/AuthController';
import { WebAuthnController } from '../controllers/WebAuthnController';
import { validate } from '../middleware/validation';
import { authenticate } from '../middleware/auth';
import { Request, Response, NextFunction } from 'express';
import { ValidationError } from '../utils/errors';

const router = Router();
const authController = new AuthController();
const webAuthnController = new WebAuthnController();

// Middleware to ensure at least one identifier (email or emailOrPhone) is provided
const requireIdentifier = (req: Request, _res: Response, next: NextFunction) => {
  if (!req.body.email && !req.body.emailOrPhone) {
    throw new ValidationError('Email sau telefon este obligatoriu');
  }
  next();
};

router.post(
  '/login',
  requireIdentifier,
  validate([
    // Accept both 'email' and 'emailOrPhone' for backwards compatibility
    body('email').optional().isEmail().withMessage('Email invalid'),
    body('emailOrPhone').optional().isString().withMessage('Email sau telefon invalid'),
    body('password').notEmpty().withMessage('Parola este obligatorie'),
  ]),
  authController.login
);

router.post(
  '/register',
  validate([
    body('email').isEmail().withMessage('Email invalid'),
    body('password')
      .isLength({ min: 8 })
      .withMessage('Parola trebuie să aibă minim 8 caractere'),
    body('memberId').optional().isInt().withMessage('ID membru invalid'),
  ]),
  authController.register
);

router.post(
  '/refresh',
  validate([
    body('refreshToken').notEmpty().withMessage('Token de refresh lipsă'),
  ]),
  authController.refreshToken
);

router.post(
  '/change-password',
  authenticate,
  validate([
    body('oldPassword').notEmpty().withMessage('Parola actuală este obligatorie'),
    body('newPassword')
      .isLength({ min: 8 })
      .withMessage('Parola nouă trebuie să aibă minim 8 caractere'),
  ]),
  authController.changePassword
);

router.get('/me', authenticate, authController.me);

router.post(
  '/forgot-password',
  validate([
    body('email').isEmail().withMessage('Email invalid'),
  ]),
  authController.requestPasswordReset
);

router.post(
  '/reset-password',
  validate([
    body('token').isString().notEmpty().withMessage('Token lipsă'),
    body('newPassword')
      .isLength({ min: 8 })
      .withMessage('Parola trebuie să aibă minim 8 caractere')
      .matches(/[A-Z]/)
      .withMessage('Parola trebuie să conțină cel puțin o literă mare')
      .matches(/[0-9]/)
      .withMessage('Parola trebuie să conțină cel puțin o cifră'),
  ]),
  authController.resetPassword
);

// GDPR consent endpoints
router.post(
  '/withdraw-consent',
  authenticate,
  authController.withdrawConsent
);

router.get(
  '/consent-status',
  authenticate,
  authController.getConsentStatus
);

// WebAuthn / Passkey routes
// Public endpoint - get configuration
router.get('/webauthn/config', webAuthnController.getConfig);

// Registration (protected - user must be logged in)
router.post('/webauthn/register/options', authenticate, webAuthnController.getRegisterOptions);
router.post('/webauthn/register/verify', authenticate, webAuthnController.verifyRegistration);

// Authentication (public - used for login)
router.post('/webauthn/login/options', webAuthnController.getLoginOptions);
router.post('/webauthn/login/verify', webAuthnController.verifyLogin);

// Credential management (protected)
router.get('/webauthn/credentials', authenticate, webAuthnController.listCredentials);
router.delete('/webauthn/credentials/:id', authenticate, webAuthnController.deleteCredential);
router.put('/webauthn/credentials/:id', authenticate, webAuthnController.renameCredential);

export default router;
