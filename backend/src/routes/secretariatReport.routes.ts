import { Router } from 'express';
import { body } from 'express-validator';
import { SecretariatReportController } from '../controllers/SecretariatReportController';
import { validate } from '../middleware/validation';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
const controller = new SecretariatReportController();

// POST /api/v1/secretariat-reports/generate
router.post(
  '/generate',
  authenticate,
  authorize('manage_secretariat_reports'),
  validate([
    body('year')
      .isInt({ min: 2000, max: 2100 })
      .withMessage('Anul trebuie să fie valid'),
  ]),
  controller.generateReport.bind(controller)
);

// GET /api/v1/secretariat-reports
router.get(
  '/',
  authenticate,
  authorize('view_secretariat_reports'),
  controller.listReports.bind(controller)
);

// GET /api/v1/secretariat-reports/:id
router.get(
  '/:id',
  authenticate,
  authorize('view_secretariat_reports'),
  controller.getReport.bind(controller)
);

// GET /api/v1/secretariat-reports/:id/download
router.get(
  '/:id/download',
  authenticate,
  authorize('view_secretariat_reports'),
  controller.downloadPptx.bind(controller)
);

// DELETE /api/v1/secretariat-reports/:id
router.delete(
  '/:id',
  authenticate,
  authorize('manage_secretariat_reports'),
  controller.deleteReport.bind(controller)
);

export default router;
