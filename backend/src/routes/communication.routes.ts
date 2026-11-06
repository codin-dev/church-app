import { Router } from 'express';
import { body } from 'express-validator';
import { CommunicationController } from '../controllers/CommunicationController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validation';
import { userRateLimit } from '../middleware/userRateLimit';

const router = Router();
const controller = new CommunicationController();

router.post(
  '/recipients',
  authenticate,
  authorize('send_bulk_messages'),
  validate([
    body('filters').optional().isObject(),
    body('filters.gender').optional().isIn(['M', 'F']),
    body('filters.isRegistered').optional().isBoolean(),
    body('filters.minAge').optional().isInt({ min: 1, max: 120 }),
    body('filters.maxAge').optional().isInt({ min: 1, max: 120 }),
    body('offset').optional().isInt({ min: 0, max: 100000 }),
  ]),
  controller.getEmailRecipients
);

router.post(
  '/email',
  authenticate,
  authorize('send_bulk_messages'),
  validate([
    body('memberIds').isArray({ min: 1, max: 500 }),
    body('memberIds.*').isInt({ min: 1 }).toInt(),
    body('subject').isString().trim().isLength({ min: 1, max: 200 }),
    body('message').isString().trim().isLength({ min: 1, max: 10000 }),
    body('filters').optional().isObject(),
    body('filters.gender').optional().isIn(['M', 'F']),
    body('filters.isRegistered').optional().isBoolean(),
    body('filters.minAge').optional().isInt({ min: 1, max: 120 }),
    body('filters.maxAge').optional().isInt({ min: 1, max: 120 }),
  ]),
  controller.sendBulkEmail
);

const filterValidators = [
  body('filters').optional().isObject(),
  body('filters.gender').optional().isIn(['M', 'F']),
  body('filters.isRegistered').optional().isBoolean(),
  body('filters.minAge').optional().isInt({ min: 1, max: 120 }),
  body('filters.maxAge').optional().isInt({ min: 1, max: 120 }),
];

router.post(
  '/push/recipients',
  authenticate,
  authorize('send_bulk_messages'),
  userRateLimit(120, 60 * 1000),
  validate(filterValidators),
  controller.getPushRecipientCount
);

router.post(
  '/push',
  authenticate,
  authorize('send_bulk_messages'),
  userRateLimit(10, 60 * 60 * 1000),
  validate([
    body('title').isString().trim().isLength({ min: 1, max: 100 }),
    body('message').isString().trim().isLength({ min: 1, max: 300 }),
    ...filterValidators,
  ]),
  controller.sendBulkPush
);

export default router;
