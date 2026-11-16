import { Router } from 'express';
import { body, param } from 'express-validator';
import { MemberTagController } from '../controllers/MemberTagController';
import { validate } from '../middleware/validation';
import { authenticate, authorize } from '../middleware/auth';
import { MAX_DB_ID } from '../utils/parseTagIds';

/**
 * Member tags, mounted at the API root: /member-tags and /members/:id/tags.
 * Seeing tags needs view_members, putting them on members (and creating one on the spot) edit_members,
 * renaming and deleting manage_members. Members never reach their own tags through these routes.
 */
const router = Router();
const controller = new MemberTagController();

const idParam = param('id').isInt({ min: 1, max: MAX_DB_ID }).withMessage('Id invalid');
const nameBody = body('name').isString().withMessage('Numele etichetei este obligatoriu');

router.get('/member-tags', authenticate, authorize('view_members'), controller.list);
router.post('/member-tags', authenticate, authorize('edit_members'), validate([nameBody]), controller.create);
router.put('/member-tags/:id', authenticate, authorize('manage_members'), validate([idParam, nameBody]), controller.rename);
router.delete('/member-tags/:id', authenticate, authorize('manage_members'), validate([idParam]), controller.remove);

router.get('/members/:id/tags', authenticate, authorize('view_members'), validate([idParam]), controller.ofMember);
router.put(
  '/members/:id/tags',
  authenticate,
  authorize('edit_members'),
  validate([
    idParam,
    body('tagIds').isArray({ max: 200 }).withMessage('Lista de etichete este invalidă'),
    body('tagIds.*').isInt({ min: 1, max: MAX_DB_ID }).withMessage('Etichetă invalidă'),
  ]),
  controller.setForMember
);

export default router;
