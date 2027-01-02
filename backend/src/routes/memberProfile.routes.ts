import { Router } from 'express';
import { body, param } from 'express-validator';
import { MemberProfileController } from '../controllers/MemberProfileController';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validation';

import { PersonalAvailabilityController } from '../controllers/PersonalAvailabilityController';

const router = Router();
const availability = new PersonalAvailabilityController();
const memberProfileController = new MemberProfileController();

router.get('/me/availability', authenticate, availability.list);
router.post('/me/availability', authenticate, availability.add);
router.delete('/me/availability/:id', authenticate, availability.remove);

// Protected routes - require authentication
router.get('/me', authenticate, memberProfileController.getProfile);
router.get('/me/schedules', authenticate, memberProfileController.getMySchedules);
router.get('/me/schedules/history', authenticate, memberProfileController.getMyScheduleHistory);
router.get('/me/notifications', authenticate, memberProfileController.getNotificationPreferences);
router.put(
  '/me/notifications',
  authenticate,
  validate(['email', 'push', 'sms'].map(field => body(field).isBoolean({ strict: true }).withMessage('Alegerea nu este validă'))),
  memberProfileController.saveNotificationPreferences
);
router.get(
  '/me/children/:memberId',
  authenticate,
  validate([param('memberId').isInt({ min: 1 }).withMessage('Membrul selectat nu este valid')]),
  memberProfileController.getCertificateChildNames
);
router.put('/me', authenticate, memberProfileController.updateProfile);

export default router;
