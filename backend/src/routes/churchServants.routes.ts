import { Router } from 'express';
import { body } from 'express-validator';
import { ChurchServantsController } from '../controllers/ChurchServantsController';
import { validate } from '../middleware/validation';
import { loadLeaderWords } from '../services/leaderWords';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
const controller = new ChurchServantsController();

/**
 * GET /api/v1/church-servants
 * Get all church servants with contact info
 * Accessible by all authenticated users (members can view the list)
 */
router.get('/', authenticate, controller.getAllServants);

/**
 * GET /api/v1/church-servants/signatories
 * The main pastor and the secretary named on printed documents
 */
router.get('/signatories', authenticate, authorize('manage_members'), controller.getSignatories);

router.put(
  '/signatories',
  authenticate,
  authorize('manage_members'),
  validate([
    body('seniorPastorId').optional({ values: 'null' }).custom(async value => {
      if (!/^\d+$/.test(String(value)) || Number(value) < 1) throw new Error(`${(await loadLeaderWords()).title} invalid`);
      return true;
    }).toInt(),
    body('secretaryId').optional({ values: 'null' }).isInt({ min: 1 }).withMessage('Secretar invalid').toInt(),
  ]),
  controller.updateSignatories
);

/**
 * GET /api/v1/church-servants/eligible
 * Get eligible members for church servant roles
 * Admin only - used for selecting members to assign positions
 */
router.get(
  '/eligible',
  authenticate,
  authorize('manage_members'),
  controller.getEligibleMembers
);

/**
 * PUT /api/v1/church-servants/:memberId/position
 * Update a member's church position
 * Admin only
 */
router.put(
  '/:memberId/position',
  authenticate,
  authorize('manage_members'),
  validate([
    body('church_position')
      .optional({ nullable: true })
      .custom((value) => {
        // Allow null (for removal) or a non-empty string (for setting position)
        if (value === null) return true;
        if (typeof value === 'string' && value.trim().length >= 1 && value.trim().length <= 255) {
          return true;
        }
        throw new Error('Poziția în biserică trebuie să fie null sau să aibă între 1 și 255 caractere');
      }),
  ]),
  controller.updateMemberPosition
);

export default router;
