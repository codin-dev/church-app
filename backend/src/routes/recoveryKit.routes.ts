import { RequestHandler, Router } from 'express';
import { RecoveryKitController, type RecoveryKitSources } from '../controllers/RecoveryKitController';
import { authenticate, requireAdmin } from '../middleware/auth';

/** Admin only. `limiter` (the sign-in limiter) slows password guessing on the download. */
export function createRecoveryKitRouter(limiter: RequestHandler, sources?: RecoveryKitSources): Router {
  const router = Router();
  const controller = new RecoveryKitController(sources);
  router.get('/status', authenticate, requireAdmin, controller.status);
  router.post('/', limiter, authenticate, requireAdmin, controller.download);
  return router;
}
