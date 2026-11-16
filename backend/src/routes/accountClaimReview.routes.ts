import { Router } from 'express';
import { param } from 'express-validator';
import { AccountClaimReviewController } from '../controllers/AccountClaimReviewController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validation';

const router = Router();
const controller = new AccountClaimReviewController();
const userId = param('userId').isInt({ min: 1 }).withMessage('ID invalid');

router.use(authenticate, authorize('approve_account_claims'));

router.get('/', controller.listPending);
router.post('/:userId/approve', validate([userId]), controller.approve);
router.post('/:userId/reject', validate([userId]), controller.reject);

export default router;
