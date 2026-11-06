import { Router } from 'express';
import { body, param } from 'express-validator';
import { LetterTypeController } from '../controllers/LetterTypeController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validation';

const router = Router();
const controller = new LetterTypeController();

const canRead = [authenticate, authorize('view_letters', 'issue_letters', 'manage_letter_templates')];
const canManage = [authenticate, authorize('manage_letter_templates')];

const idParam = param('id').isInt({ min: 1 }).withMessage('ID invalid');
const typeBody = [
  body('name').isString().trim().isLength({ min: 1, max: 150 }).withMessage('Numele este obligatoriu'),
  body('title').isString().trim().isLength({ min: 1, max: 200 }).withMessage('Titlul este obligatoriu'),
  body(['bodyMale', 'bodyFemale']).isString().isLength({ min: 1, max: 50000 }).withMessage('Textul lipsește sau este prea lung'),
  body('bodyNeutral').optional({ values: 'null' }).isString().isLength({ max: 50000 }).withMessage('Textul neutru este prea lung'),
  body(['signPastor', 'signSecretary']).isBoolean().withMessage('Semnăturile sunt invalide'),
  body(['showStamp', 'isActive', 'isConfidential']).optional().isBoolean().withMessage('Valoare invalidă'),
];

router.get('/', ...canRead, controller.list);
router.get('/fields', ...canRead, controller.fields);
router.post('/', ...canManage, validate(typeBody), controller.create);
router.put('/:id', ...canManage, validate([idParam, ...typeBody]), controller.update);
router.delete('/:id', ...canManage, validate([idParam]), controller.delete);
// An unsaved text filled with a sample recipient
router.post('/preview', ...canManage, validate([
  body('bodyHtml').isString().isLength({ max: 50000 }).withMessage('Textul este prea lung'),
  body('variant').optional().isIn(['M', 'F', 'N']).withMessage('Variantă invalidă'),
]), controller.preview);

export default router;
