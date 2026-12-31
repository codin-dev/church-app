import { NextFunction, Request, Response, Router } from 'express';
import multer from 'multer';
import { body } from 'express-validator';
import { SettingsController } from '../controllers/SettingsController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validation';
import { MAX_LOGO_BYTES } from '../services/ChurchLogoService';
import { ValidationError } from '../utils/errors';

const router = Router();
const settingsController = new SettingsController();
const requireManageSettings = [authenticate, authorize('manage_settings')];

router.get(
  '/',
  authenticate,
  settingsController.getSettings
);

router.put(
  '/',
  authenticate,
  authorize('manage_settings'),
  settingsController.updateSettings
);

const logoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_LOGO_BYTES, files: 1 } });

/** Turns an upload that is too large or malformed into a normal 400 response. */
function acceptLogo(req: Request, res: Response, next: NextFunction) {
  logoUpload.single('logo')(req, res, (error?: unknown) => {
    if (!error) return next();
    const tooLarge = (error as { code?: string }).code === 'LIMIT_FILE_SIZE';
    next(new ValidationError(tooLarge ? 'Imaginea este prea mare. Dimensiunea maximă este 2 MB.' : 'Încărcarea imaginii a eșuat'));
  });
}

router.post('/logo', requireManageSettings, acceptLogo, settingsController.uploadLogo);
router.delete('/logo', requireManageSettings, settingsController.deleteLogo);

router.post('/notification-queue/resolve', requireManageSettings, settingsController.resolveDelivery);
router.get('/notification-queue', requireManageSettings, settingsController.getQueue);
router.get('/approval-alerts', requireManageSettings, settingsController.getAlerts);
router.put('/approval-alerts', requireManageSettings, settingsController.saveAlerts);

router.get('/email', requireManageSettings, settingsController.getEmailSettings);

router.put(
  '/email',
  requireManageSettings,
  validate([
    body('host').isString().trim().isLength({ min: 1, max: 255 }),
    body('port').isInt({ min: 1, max: 65535 }),
    body('secure').isBoolean(),
    body('username').isEmail().withMessage('Adresa Gmail de autentificare nu este validă'),
    body('appPassword').optional({ values: 'falsy' }).isString().isLength({ max: 256 }),
    body('senderName').isString().trim().isLength({ min: 1, max: 255 }),
    body('senderEmail').isEmail().withMessage('Adresa expeditorului nu este validă'),
  ]),
  settingsController.updateEmailSettings
);

router.post(
  '/email/test',
  requireManageSettings,
  validate([body('recipient').isEmail().withMessage('Adresa pentru test nu este validă')]),
  settingsController.testEmailSettings
);

export default router;
