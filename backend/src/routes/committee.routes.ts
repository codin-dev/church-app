import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { CommitteeController } from '../controllers/CommitteeController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validation';

const router = Router();
const committeeController = new CommitteeController();

// Get all committees (with optional filters)
router.get(
  '/',
  authenticate,
  authorize('view_committees'),
  validate([
    query('status').optional().isIn(['active', 'expired', 'archived']),
  ]),
  committeeController.getAllCommittees.bind(committeeController)
);

// Get active committee
router.get(
  '/active',
  authenticate,
  authorize('view_committees'),
  committeeController.getActiveCommittee.bind(committeeController)
);

// Get committee by ID
router.get(
  '/:id',
  authenticate,
  authorize('view_committees'),
  validate([
    param('id').isInt({ min: 1 }),
  ]),
  committeeController.getCommitteeById.bind(committeeController)
);

// Get committee history
router.get(
  '/:id/history',
  authenticate,
  authorize('view_committees_history'),
  validate([
    param('id').isInt({ min: 1 }),
  ]),
  committeeController.getCommitteeHistory.bind(committeeController)
);

// Get member's committees
router.get(
  '/member/:memberId',
  authenticate,
  authorize('view_committees'),
  validate([
    param('memberId').isInt({ min: 1 }),
  ]),
  committeeController.getMemberCommittees.bind(committeeController)
);

// Create new committee
router.post(
  '/',
  authenticate,
  authorize('manage_committees'),
  validate([
    body('start_date').isISO8601().withMessage('Data de început invalidă'),
    body('end_date').optional().isISO8601().withMessage('Data de încheiere invalidă'),
    body('election_date').optional().isISO8601().withMessage('Data alegerilor invalidă'),
    body('status').optional().isIn(['active', 'expired', 'archived']),
    body('name').optional().isString().trim().isLength({ min: 3, max: 255 }),
    body('notes').optional().isString(),
  ]),
  committeeController.createCommittee.bind(committeeController)
);

// Update committee
router.put(
  '/:id',
  authenticate,
  authorize('manage_committees'),
  validate([
    param('id').isInt({ min: 1 }),
    body('name').optional().isString().trim().isLength({ min: 3, max: 255 }),
    body('start_date').optional().isISO8601(),
    body('end_date').optional().isISO8601(),
    body('election_date').optional().isISO8601(),
    body('status').optional().isIn(['active', 'expired', 'archived']),
    body('notes').optional().isString(),
  ]),
  committeeController.updateCommittee.bind(committeeController)
);

// Delete committee
router.delete(
  '/:id',
  authenticate,
  authorize('manage_committees'),
  validate([
    param('id').isInt({ min: 1 }),
  ]),
  committeeController.deleteCommittee.bind(committeeController)
);

// Create new version
router.post(
  '/:id/version',
  authenticate,
  authorize('manage_committees'),
  validate([
    param('id').isInt({ min: 1 }),
    body('start_date').isISO8601().withMessage('Data de început este obligatorie'),
    body('end_date').optional().isISO8601(),
    body('election_date').optional().isISO8601(),
    body('name').optional().isString().trim().isLength({ min: 3, max: 255 }),
    body('notes').optional().isString(),
  ]),
  committeeController.createNewVersion.bind(committeeController)
);

// Add member to committee
router.post(
  '/:id/members',
  authenticate,
  authorize('manage_committees'),
  validate([
    param('id').isInt({ min: 1 }),
    body('member_id').isInt({ min: 1 }).withMessage('member_id invalid'),
    body('role').isString().trim().isLength({ min: 1, max: 50 }).withMessage('Rol invalid'),
  ]),
  committeeController.addMember.bind(committeeController)
);

// Update member role
router.put(
  '/:id/members/:memberId',
  authenticate,
  authorize('manage_committees'),
  validate([
    param('id').isInt({ min: 1 }),
    param('memberId').isInt({ min: 1 }),
    body('role').isString().trim().isLength({ min: 1, max: 50 }).withMessage('Rol invalid'),
  ]),
  committeeController.updateMemberRole.bind(committeeController)
);

// Remove member from committee
router.delete(
  '/:id/members/:memberId',
  authenticate,
  authorize('manage_committees'),
  validate([
    param('id').isInt({ min: 1 }),
    param('memberId').isInt({ min: 1 }),
  ]),
  committeeController.removeMember.bind(committeeController)
);

export default router;
