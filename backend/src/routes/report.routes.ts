import { Router } from 'express';
import { query } from 'express-validator';
import { ReportController } from '../controllers/ReportController';
import { validate } from '../middleware/validation';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
const reportController = new ReportController();

router.get(
  '/members',
  authenticate,
  authorize('generate_reports'),
  validate([
    query('format')
      .optional()
      .isIn(['excel', 'csv'])
      .withMessage('Format invalid'),
  ]),
  reportController.generateMemberReport
);

router.get(
  '/demographics',
  authenticate,
  authorize('generate_reports'),
  reportController.generateDemographicsReport
);

router.get(
  '/birthdays',
  authenticate,
  authorize('generate_reports'),
  validate([
    query('month')
      .isInt({ min: 1, max: 12 })
      .withMessage('Luna trebuie să fie între 1 și 12'),
  ]),
  reportController.generateBirthdayReport
);

router.get(
  '/growth',
  authenticate,
  authorize('generate_reports'),
  validate([
    query('startDate')
      .isISO8601()
      .withMessage('Data de început invalidă'),
    query('endDate')
      .isISO8601()
      .withMessage('Data de sfârșit invalidă'),
  ]),
  reportController.generateGrowthReport
);

router.get(
  '/family-statistics',
  authenticate,
  authorize('generate_reports'),
  reportController.generateFamilyStatistics
);

router.get(
  '/families',
  authenticate,
  authorize('generate_reports'),
  validate([
    query('format')
      .optional()
      .isIn(['excel', 'csv'])
      .withMessage('Format invalid'),
  ]),
  reportController.generateFamilyReport
);

router.get(
  '/members/enhanced-export',
  authenticate,
  authorize('generate_reports'),
  validate([
    query('format')
      .optional()
      .isIn(['excel', 'csv'])
      .withMessage('Format invalid'),
  ]),
  reportController.generateEnhancedMemberExport
);

router.get(
  '/members/import-template',
  authenticate,
  authorize('generate_reports'),
  validate([
    query('format')
      .optional()
      .isIn(['excel', 'csv'])
      .withMessage('Format invalid'),
  ]),
  reportController.generateImportTemplate
);

export default router;
