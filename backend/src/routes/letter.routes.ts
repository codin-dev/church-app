import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { LetterController } from '../controllers/LetterController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validation';

const router = Router();
const controller = new LetterController();

const canView = [authenticate, authorize('view_letters')];
const canIssue = [authenticate, authorize('issue_letters')];

const idParam = param('id').isInt({ min: 1 }).withMessage('ID invalid');
const variant = body('variant').optional().isIn(['M', 'F', 'N']).withMessage('Variantă invalidă');
const recipient = [
  body('recipientName').optional().isString().isLength({ max: 255 }).withMessage('Numele este prea lung'),
  body('recipientAddress').optional().isString().isLength({ max: 1000 }).withMessage('Adresa este prea lungă'),
  variant,
];

// A member's own issued letters (Documentele mele); registered before /:id
router.get('/mine', authenticate, controller.mine);
router.get('/mine/:id/pdf', authenticate, validate([idParam]), controller.minePdfFile);
// Confidential letters a pastor gave to this account's member, even one without access to the Scrisori page
router.get('/shared', authenticate, controller.shared);
router.get('/shared/:id/pdf', authenticate, validate([idParam]), controller.sharedPdfFile);

// Confidential letters: what this user may do with them, and the pastors' overview; before /:id
router.get('/access', authenticate, controller.access);
router.get('/confidential-overview', authenticate, controller.overview);

router.get('/', ...canView, validate([
  query('year').optional().isInt({ min: 2000, max: 2100 }).withMessage('An invalid'),
  query('letterTypeId').optional().isInt({ min: 1 }).withMessage('Tip invalid'),
  query('state').optional().isIn(['draft', 'issued', 'cancelled']).withMessage('Stare invalidă'),
]), controller.list);
router.get('/:id', ...canView, validate([idParam]), controller.get);
router.get('/:id/pdf', ...canView, validate([idParam]), controller.pdfFile);
// Who opened a confidential letter; pastors only (checked in the service)
router.get('/:id/reads', ...canView, validate([idParam]), controller.reads);
// Who besides the pastors may read one confidential letter; the pastors alone decide (ConfidentialReaderService)
router.get('/:id/readers', ...canView, validate([idParam]), controller.readersOf);
router.post('/:id/readers', ...canView, validate([
  idParam, body('memberId').isInt({ min: 1 }).withMessage('Membru invalid'),
]), controller.addReader);
router.delete('/:id/readers/:memberId', ...canView, validate([
  idParam, param('memberId').isInt({ min: 1 }).withMessage('Membru invalid'),
]), controller.removeReader);

router.post('/', ...canIssue, validate([
  body('letterTypeId').isInt({ min: 1 }).withMessage('Alegeți tipul scrisorii'),
  body('memberId').optional({ values: 'null' }).isInt({ min: 1 }).withMessage('Membru invalid'),
  ...recipient,
]), controller.create);
router.put('/:id', ...canIssue, validate([
  idParam,
  ...recipient,
  body('title').optional().isString().isLength({ max: 200 }).withMessage('Titlul este prea lung'),
  body('bodyHtml').optional().isString().isLength({ max: 50000 }).withMessage('Textul este prea lung'),
]), controller.update);
router.delete('/:id', ...canIssue, validate([idParam]), controller.delete);
router.post('/:id/issue', ...canIssue, validate([idParam]), controller.issue);
// A new draft for a letter whose registry number was cancelled
router.post('/:id/reissue', ...canIssue, validate([idParam]), controller.reissue);

export default router;
