import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { AgendaController } from '../controllers/AgendaController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validation';
import { AGENDA_CATEGORIES } from '../services/AgendaService';

const router = Router();
const controller = new AgendaController();

const canView = [authenticate, authorize('view_agenda')];
const canManage = [authenticate, authorize('manage_agenda')];

const idParam = param('id').isInt({ min: 1 }).withMessage('ID invalid');
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const eventBody = [
  body('title').isString().trim().isLength({ min: 1, max: 200 }).withMessage('Scrieți ce eveniment este'),
  body('eventDate').isISO8601({ strict: true }).withMessage('Alegeți o dată'),
  body('category').optional().isIn(AGENDA_CATEGORIES).withMessage('Tip de eveniment invalid'),
  body(['startTime', 'endTime']).optional({ values: 'falsy' }).matches(TIME).withMessage('Ora este invalidă'),
  body('endTime').optional({ values: 'falsy' }).custom((end, { req }) => !req.body.startTime || end > req.body.startTime)
    .withMessage('Ora de final trebuie să fie după ora de început'),
  body('location').optional({ values: 'null' }).isString().isLength({ max: 200 }).withMessage('Locul este prea lung'),
  body('notes').optional({ values: 'null' }).isString().isLength({ max: 5000 }).withMessage('Detaliile sunt prea lungi'),
  body('responsibleUserId').optional({ values: 'null' }).isInt({ min: 1 }).withMessage('Persoană invalidă'),
];

// The phone calendar has no session: the secret link is the key
router.get('/feed/:token.ics', validate([param('token').matches(/^[a-f0-9]{48}$/)]), controller.feed);

router.get('/', ...canView, validate([
  query(['from', 'to']).isISO8601({ strict: true }).withMessage('Interval de date invalid'),
]), controller.list);
router.get('/people', ...canView, controller.people);
router.post('/feed-token', ...canView, validate([body('renew').optional().isBoolean()]), controller.feedToken);
router.post('/', ...canManage, validate(eventBody), controller.create);
router.put('/:id', ...canManage, validate([idParam, ...eventBody]), controller.update);
router.delete('/:id', ...canManage, validate([idParam]), controller.delete);

export default router;
