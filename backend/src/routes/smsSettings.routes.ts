import { Router } from 'express';
import { SmsSettingsController } from '../controllers/SmsSettingsController';
import { authenticate, authorize } from '../middleware/auth';
import { body, param } from 'express-validator';
import { validate } from '../middleware/validation';

const router = Router();
const controller = new SmsSettingsController();

// All routes require authentication and manage_settings permission
// (reusing existing permission since SMS settings are part of church settings)
const requireManageSettings = [authenticate, authorize('manage_settings')];

/**
 * GET /api/v1/sms-settings
 * Get all SMS provider configurations
 */
router.get('/', requireManageSettings, controller.getAll);

/**
 * GET /api/v1/sms-settings/active
 * Get currently active SMS provider
 */
router.get('/active', requireManageSettings, controller.getActive);

/**
 * GET /api/v1/sms-settings/balance
 * Get SMSO balance (only if SMSO is active)
 */
router.get('/balance', requireManageSettings, controller.getBalance);

/**
 * GET /api/v1/sms-settings/senders
 * Get SMSO senders list (active provider)
 */
router.get('/senders', requireManageSettings, controller.getSenders);

/**
 * POST /api/v1/sms-settings/test
 * Test connection to SMS provider
 */
router.post(
  '/test',
  requireManageSettings,
  validate([
    body('provider')
      .isIn(['console', 'twilio', 'smso'])
      .withMessage('Provider must be one of: console, twilio, smso'),
    body('config').isObject().withMessage('Config must be an object'),
  ]),
  controller.testConnection
);

/**
 * POST /api/v1/sms-settings
 * Create new SMS provider configuration
 */
router.post(
  '/',
  requireManageSettings,
  validate([
    body('provider')
      .isIn(['console', 'twilio', 'smso'])
      .withMessage('Provider must be one of: console, twilio, smso'),
    body('config').isObject().withMessage('Config must be an object'),
  ]),
  controller.create
);

/**
 * GET /api/v1/sms-settings/:id
 * Get SMS provider by ID
 */
router.get(
  '/:id',
  requireManageSettings,
  validate([param('id').isInt().withMessage('ID must be an integer')]),
  controller.getById
);

/**
 * PUT /api/v1/sms-settings/:id
 * Update SMS provider configuration
 */
router.put(
  '/:id',
  requireManageSettings,
  validate([
    param('id').isInt().withMessage('ID must be an integer'),
    body('config').isObject().withMessage('Config must be an object'),
  ]),
  controller.update
);

/**
 * PUT /api/v1/sms-settings/:id/activate
 * Activate a specific provider
 */
router.put(
  '/:id/activate',
  requireManageSettings,
  validate([param('id').isInt().withMessage('ID must be an integer')]),
  controller.activate
);

/**
 * DELETE /api/v1/sms-settings/:id
 * Delete SMS provider configuration
 */
router.delete(
  '/:id',
  requireManageSettings,
  validate([param('id').isInt().withMessage('ID must be an integer')]),
  controller.delete
);

/**
 * GET /api/v1/sms-settings/:id/senders
 * Get SMSO senders list for specific provider
 */
router.get(
  '/:id/senders',
  requireManageSettings,
  validate([param('id').isInt().withMessage('ID must be an integer')]),
  controller.getSenders
);

export default router;
