import { Router } from 'express';
import { body, param } from 'express-validator';
import { GeocodingComparisonController } from '../controllers/GeocodingComparisonController';
import { authorize } from '../middleware/auth';
import { validate } from '../middleware/validation';

const router = Router();
const controller = new GeocodingComparisonController();
const memberId = (id: unknown) => Number.isInteger(id) && Number(id) > 0 && Number(id) <= 2147483647;
const scope = body('ids').custom(value => value === null ||
  (Array.isArray(value) && value.length > 0 && value.length <= 1000 && value.every(memberId)))
  .withMessage('Selectează cel mult 1.000 de persoane sau alege toate adresele eligibile.');
const count = (field: string) => body(field).custom(value => Number.isSafeInteger(value) && value >= 0)
  .withMessage('Verifică estimarea înainte de pornire.');
const sources = body('sources').custom(value => Array.isArray(value) && value.length <= 2 &&
  value.every(source => source === 'geoapify' || source === 'tomtom'))
  .withMessage('Verifică estimarea înainte de pornire.');
const identifier = (field: string) => param(field).matches(/^[1-9]\d{0,14}$/).withMessage('Identificator invalid.');
const version = body('version').custom(value => typeof value === 'string' && /^\d{1,10}:(\d{1,10}|-)$/.test(value))
  .withMessage('Reîncarcă rezultatul înainte să confirmi poziția.');

router.use(authorize('edit_members'));
router.post('/preview', validate([scope]), controller.preview);
router.post('/', validate([scope, count('members'), count('addresses'), count('externalRequests'), sources]), controller.enqueue);
router.get('/latest', controller.latest);
router.post('/:batchId/results', validate([
  identifier('batchId'),
  body('page').custom(value => Number.isInteger(value) && value >= 1 && value <= 1000000).withMessage('Pagină invalidă.'),
]), controller.results);
router.put('/jobs/:jobId/pin', validate([
  identifier('jobId'), version, body('source').custom(value => value === 'local' || value === 'tomtom' || value === 'geoapify')
    .withMessage('Sursă invalidă.'),
]), controller.apply);

export default router;
