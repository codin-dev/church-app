import { Router } from 'express';
import { ProjectReadController } from '../controllers/ProjectReadController';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validation';
import { publicContributionQuery } from './projectValidators';

const router = Router();
const controller = new ProjectReadController();

// Search engines must never index church projects, not even through the API.
router.use((_req, res, next) => {
  res.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  next();
});

router.get('/', authenticate, controller.memberList);
router.get('/:slug', authenticate, controller.memberBySlug);
router.get('/:slug/contributions', authenticate, validate(publicContributionQuery), controller.memberContributions);

export default router;
