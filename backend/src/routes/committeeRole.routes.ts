import { Router } from 'express';
import { body, param } from 'express-validator';
import { CommitteeRoleController } from '../controllers/CommitteeRoleController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validation';

const router = Router();
const controller = new CommitteeRoleController();

const keyParam = param('key').isString().isLength({ min: 1, max: 50 }).withMessage('Cheie invalidă');
const roleBody = [
  body('label').isString().trim().isLength({ min: 1, max: 255 }).withMessage('Numele rolului este obligatoriu și are cel mult 255 de caractere'),
  body('sortOrder').optional({ values: 'null' }).isInt({ min: 0, max: 100000 }).withMessage('Ordinea este invalidă').toInt(),
];

/** Every signed-in user: the committee pages show these labels */
router.get('/', authenticate, controller.list);
router.post('/', authenticate, authorize('manage_settings'), validate(roleBody), controller.create);
router.put('/:key', authenticate, authorize('manage_settings'), validate([keyParam, ...roleBody]), controller.update);
router.delete('/:key', authenticate, authorize('manage_settings'), validate([keyParam]), controller.delete);

export default router;
