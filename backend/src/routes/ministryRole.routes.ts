import { Router } from 'express';
import { body } from 'express-validator';
import { MinistryRoleController } from '../controllers/MinistryRoleController';
import { validate } from '../middleware/validation';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
const controller = new MinistryRoleController();

/**
 * GET /api/v1/ministry-roles
 * List all ministry roles
 * Accessible by all authenticated users
 */
router.get('/', authenticate, controller.getAll);

/**
 * GET /api/v1/ministry-roles/members/:memberId
 * Get roles for a specific member
 * Accessible by all authenticated users
 */
router.get('/members/:memberId', authenticate, controller.getMemberRoles);

/**
 * PUT /api/v1/ministry-roles/members/:memberId
 * Set member's roles (replace all)
 * Requires manage_schedules permission
 */
router.put(
  '/members/:memberId',
  authenticate,
  authorize('edit_members'),
  validate([
    body('roleIds')
      .isArray()
      .withMessage('roleIds trebuie să fie un array'),
    body('roleIds.*')
      .isInt({ min: 1 })
      .withMessage('Fiecare roleId trebuie să fie un număr întreg pozitiv'),
  ]),
  controller.setMemberRoles
);

/**
 * GET /api/v1/ministry-roles/:roleId/members
 * List members with a specific role
 * Accessible by all authenticated users
 */
router.get('/:roleId/members', authenticate, controller.getMembersByRole);

export default router;
