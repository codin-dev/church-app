import { Router } from 'express';
import { MemberUpdateRequestController } from '../controllers/MemberUpdateRequestController';
import { body, param } from 'express-validator';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validation';
import { MAX_DB_ID } from '../utils/parseTagIds';

/**
 * Data update requests, mounted at the API root. The texts are edited with manage_members;
 * the request is sent from a member's record with edit_members.
 */
const router = Router();
const controller = new MemberUpdateRequestController();

const templates = '/member-update-request-templates';
router.get(templates, authenticate, authorize('manage_members'), controller.listTemplates);
router.put(`${templates}/:key`, authenticate, authorize('manage_members'), controller.saveTemplate);
router.post(`${templates}/:key/reset`, authenticate, authorize('manage_members'), controller.resetTemplate);
router.post(`${templates}/:key/preview`, authenticate, authorize('manage_members'), controller.previewTemplate);

const memberId = param('id').isInt({ min: 1, max: MAX_DB_ID }).withMessage('Id invalid');
router.get('/members/:id/update-request', authenticate, authorize('edit_members'), validate([memberId]), controller.context);
router.post(
  '/members/:id/update-request',
  authenticate,
  authorize('edit_members'),
  validate([
    memberId,
    body('channels').isArray({ min: 1, max: 3 }).withMessage('Alegeți cel puțin un canal'),
    body('channels.*').isIn(['sms', 'email', 'whatsapp']).withMessage('Canal necunoscut'),
  ]),
  controller.send
);

export default router;
