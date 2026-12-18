import { filterBody } from '../middleware/filterBody';
import { Router } from 'express';
import { body, query } from 'express-validator';
import { ReportController } from '../controllers/ReportController';
import { validate } from '../middleware/validation';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
const reportController = new ReportController();

// A file with members' data (names, birth dates, contacts) needs export_data, the full level of "Rapoarte și export";
// generate_reports alone shows only the statistics on screen. The import template has no data.

const generateMemberReportHandlers = [
  authenticate,
  authorize('export_data'),
  filterBody('format'),
  validate([
    body('format')
      .optional()
      .isIn(['excel', 'csv'])
      .withMessage('Format invalid'),
  ]),
  reportController.generateMemberReport
];
router.get('/members', ...generateMemberReportHandlers);
router.post('/members', ...generateMemberReportHandlers);

router.get(
  '/demographics',
  authenticate,
  authorize('generate_reports'),
  reportController.generateDemographicsReport
);

router.get(
  '/birthdays',
  authenticate,
  authorize('export_data'),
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
  authorize('export_data'),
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
  authorize('export_data'),
  validate([
    query('format')
      .optional()
      .isIn(['excel', 'csv'])
      .withMessage('Format invalid'),
  ]),
  reportController.generateFamilyReport
);

const generateEnhancedMemberExportHandlers = [
  authenticate,
  authorize('export_data'),
  filterBody('format'),
  validate([
    body('format')
      .optional()
      .isIn(['excel', 'csv'])
      .withMessage('Format invalid'),
  ]),
  reportController.generateEnhancedMemberExport
];
router.get('/members/enhanced-export', ...generateEnhancedMemberExportHandlers);
router.post('/members/enhanced-export', ...generateEnhancedMemberExportHandlers);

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
