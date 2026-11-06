import { Router } from 'express';
import { body, param } from 'express-validator';
import { ServantTypeController } from '../controllers/ServantTypeController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validation';

const router = Router();
const controller = new ServantTypeController();

const idParam = param('id').isInt({ min: 1 }).withMessage('ID invalid');
const typeBody = [
  body('name').isString().trim().isLength({ min: 1, max: 255 }).withMessage('Numele tipului este obligatoriu și are cel mult 255 de caractere'),
  body('sortOrder').optional({ values: 'null' }).isInt({ min: 0, max: 100000 }).withMessage('Ordinea este invalidă').toInt(),
  body(['leadsChurch', 'signsDocuments', 'requiresMale']).isBoolean().withMessage('Valoare invalidă'),
];

/** Every signed-in user: the church servants list they already see shows these names */
router.get('/', authenticate, controller.list);
router.get('/access', authenticate, controller.access);
router.post('/', authenticate, authorize('manage_settings'), validate(typeBody), controller.create);
router.put('/:id', authenticate, authorize('manage_settings'), validate([idParam, ...typeBody]), controller.update);
router.delete('/:id', authenticate, authorize('manage_settings'), validate([idParam]), controller.delete);

export default router;
