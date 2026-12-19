import { Router } from 'express';
import { param, query } from 'express-validator';
import { ChurchTimelineController } from '../controllers/ChurchTimelineController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validation';

const router = Router();
const controller = new ChurchTimelineController();

router.use((_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});
router.use(authenticate, authorize('view_members', 'view_events'));
router.get('/years', controller.years);
router.get('/years/:year', validate([
  param('year').isInt({ min: 1, max: 9999 }).withMessage('An invalid.'),
]), controller.year);
router.get('/undated', validate([
  query('page').optional().isInt({ min: 1, max: 100000 }).withMessage('Pagină invalidă.'),
]), controller.undated);

export default router;
