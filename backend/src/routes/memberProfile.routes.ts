import { Router } from 'express';
import { param } from 'express-validator';
import { MemberProfileController } from '../controllers/MemberProfileController';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validation';

const router = Router();
const memberProfileController = new MemberProfileController();

// Protected routes - require authentication
router.get('/me', authenticate, memberProfileController.getProfile);
router.get('/me/schedules', authenticate, memberProfileController.getMySchedules);
router.get(
  '/me/children/:memberId',
  authenticate,
  validate([param('memberId').isInt({ min: 1 }).withMessage('Membrul selectat nu este valid')]),
  memberProfileController.getCertificateChildNames
);
router.put('/me', authenticate, memberProfileController.updateProfile);

export default router;
