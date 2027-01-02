import { filterBody } from '../middleware/filterBody';
import { Router } from 'express';
import { body, query } from 'express-validator';
import { MemberController } from '../controllers/MemberController';
import { HistoryController } from '../controllers/HistoryController';
import { historyValidators } from './historyValidators';
import { validate } from '../middleware/validation';
import { authenticate, authorize, requireAdmin } from '../middleware/auth';

const router = Router();
const memberController = new MemberController();
const historyController = new HistoryController();

const getMembersHandlers = [
  authenticate,
  authorize('view_members'),
  filterBody('page', 'limit', 'sortBy', 'sortOrder', 'includeRoles'),
  validate([
    body('page').optional().isInt({ min: 1 }).withMessage('Pagina invalidă'),
    body('limit').optional().isInt({ min: 1, max: 1000 }).withMessage('Limită invalidă'),
    body('isRegistered').optional().isBoolean().withMessage('isRegistered trebuie să fie boolean'),
    body('gender').optional().isIn(['M', 'F']).withMessage('Gen invalid'),
    body('memberStatus').optional().isIn(['active', 'inactive', 'transfer', 'excluded', 'deceased', 'manual', 'all']).withMessage('Status membru invalid'),
    body('minAge').optional().isInt({ min: 1, max: 120 }).withMessage('Vârsta minimă trebuie să fie între 1 și 120'),
    body('maxAge').optional().isInt({ min: 1, max: 120 }).withMessage('Vârsta maximă trebuie să fie între 1 și 120'),
  ]),
  memberController.getMembers
];
router.get('/', ...getMembersHandlers);
router.post('/search', ...getMembersHandlers);

router.get(
  '/:id',
  authenticate,
  authorize('view_members'),
  memberController.getMemberById
);

router.get(
  '/:id/sheet-pdf',
  authenticate,
  authorize('view_members'),
  memberController.downloadSheetPdf
);

// Change history stays with administrators: it shows past personal data too
router.get(
  '/:id/history',
  authenticate,
  requireAdmin,
  validate(historyValidators),
  historyController.forMember
);

router.post(
  '/',
  authenticate,
  authorize('manage_members'),
  validate([
    body('first_name').trim().notEmpty().withMessage('Prenumele este obligatoriu'),
    body('last_name').trim().notEmpty().withMessage('Numele de familie este obligatoriu'),
    body('birth_date').isISO8601().withMessage('Data nașterii invalidă'),
    body('gender').isIn(['M', 'F']).withMessage('Genul trebuie să fie M sau F'),
    body('marital_status').optional().isIn(['S', 'M', 'W', 'D']).withMessage('Status marital invalid'),
    body('email').optional({ values: 'falsy' }).isEmail().withMessage('Email invalid'),
  ]),
  memberController.createMember
);

router.put(
  '/:id',
  authenticate,
  authorize('edit_members'),
  validate([
    body('first_name').optional().trim().notEmpty().withMessage('Prenumele nu poate fi gol'),
    body('last_name').optional().trim().notEmpty().withMessage('Numele nu poate fi gol'),
    body('birth_date').optional().isISO8601().withMessage('Data nașterii invalidă'),
    body('gender').optional().isIn(['M', 'F']).withMessage('Gen invalid'),
    body('email').optional({ values: 'falsy' }).isEmail().withMessage('Email invalid'),
  ]),
  memberController.updateMember
);

router.delete(
  '/:id',
  authenticate,
  authorize('delete_members'),
  memberController.deleteMember
);

router.get(
  '/family/:familyId',
  authenticate,
  authorize('view_members'),
  memberController.getFamilyMembers
);

router.post(
  '/:id/create-account',
  authenticate,
  authorize('manage_members'),
  memberController.createAccount
);

router.put(
  '/:id/promote',
  authenticate,
  authorize('manage_members'),
  validate([
    body('memberSince').optional().isISO8601().withMessage('Data membru din invalidă'),
    body('memberMethod').optional().isIn(['B', 'T']).withMessage('Metodă intrare invalidă'),
    body('baptismDate').optional().isString().withMessage('Data botez invalidă'),
  ]),
  memberController.promoteMember
);

router.post(
  '/:id/status',
  authenticate,
  authorize('manage_members'),
  validate([
    body('status').isIn(['active', 'transfer', 'excluded', 'deceased', 'manual']).withMessage('Status invalid'),
    body('reason').optional({ values: 'null' }).isString().isLength({ max: 500 }).withMessage('Motivul trebuie să fie text (cel mult 500 de caractere)'),
    body('transferToChurch').optional({ values: 'null' }).isString().isLength({ max: 255 }).withMessage('Biserica de transfer trebuie să fie text'),
    body('notes').optional({ values: 'null' }).isString().withMessage('Notele trebuie să fie text'),
    body('effectiveDate').optional({ values: 'null' }).isISO8601({ strict: true }).withMessage('Data este invalidă'),
    body('familyMemberIds').optional().isArray({ max: 50 }).withMessage('Lista membrilor familiei este invalidă'),
    body('familyMemberIds.*').isInt({ min: 1 }).withMessage('Lista membrilor familiei este invalidă'),
  ]),
  memberController.updateMemberStatus
);

router.get(
  '/:id/status-impact',
  authenticate,
  authorize('manage_members'),
  validate([
    query('status').isIn(['active', 'transfer', 'excluded', 'deceased', 'manual']).withMessage('Status invalid'),
  ]),
  memberController.getStatusImpact
);

router.get(
  '/:id/status-history',
  authenticate,
  authorize('view_members'),
  memberController.getStatusHistory
);

export default router;
