import { Router } from 'express';
import { DashboardController } from '../controllers/DashboardController';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
const dashboardController = new DashboardController();

router.get(
  '/statistics',
  authenticate,
  authorize('view_dashboard'),
  dashboardController.getStatistics
);

router.get(
  '/activity',
  authenticate,
  authorize('view_dashboard'),
  dashboardController.getRecentActivity
);

export default router;
