import { Router } from 'express';
import { ProjectReadController } from '../controllers/ProjectReadController';
import { publicRateLimit } from '../middleware/publicRateLimit';
import { validate } from '../middleware/validation';
import { publicContributionQuery } from './projectValidators';

const router = Router();
const controller = new ProjectReadController();

// Search engines must never index church projects, not even through the API.
router.use((_req, res, next) => {
  res.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  next();
});

// A whole congregation behind one church Wi-Fi (NAT) shares an IP: the limit is generous and the
// controller serves repeated reads from a 30-second in-process cache.
const limit = publicRateLimit('public-project', 1000, 15 * 60 * 1000);

router.get('/:slug', limit, controller.publicBySlug);
router.get('/:slug/contributions', limit, validate(publicContributionQuery), controller.publicContributions);

export default router;
