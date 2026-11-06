import { Router } from 'express';
import { body } from 'express-validator';
import { PushController } from '../controllers/PushController';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validation';
import { userRateLimit } from '../middleware/userRateLimit';

const router = Router();
const controller = new PushController();
const deviceLimit = userRateLimit(20, 15 * 60 * 1000);

router.get('/public-key', controller.getPublicKey);

router.post(
  '/subscriptions',
  authenticate,
  deviceLimit,
  validate([
    body('endpoint').isString().isLength({ min: 1, max: 1000 }),
    body('keys.p256dh').isString().isLength({ min: 1, max: 200 }),
    body('keys.auth').isString().isLength({ min: 1, max: 100 }),
  ]),
  controller.subscribe
);

router.post(
  '/subscriptions/remove',
  authenticate,
  deviceLimit,
  validate([body('endpoint').isString().isLength({ min: 1, max: 1000 })]),
  controller.unsubscribe
);

router.post('/test', authenticate, userRateLimit(5, 15 * 60 * 1000), controller.sendTest);

export default router;
