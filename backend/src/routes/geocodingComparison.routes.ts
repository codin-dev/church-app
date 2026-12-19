import { Router } from 'express';
import { body, param } from 'express-validator';
import type { AuthenticatedRequest } from '../types';
import { authorize } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validate } from '../middleware/validation';
import { GeocodingComparisonService } from '../services/GeocodingComparisonService';

const router = Router();
const service = new GeocodingComparisonService();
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
router.post('/preview', validate([scope]), asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.preview(req.body.ids) });
}));
router.post('/', validate([scope, count('members'), count('addresses'), count('externalRequests'), sources]),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { ids, members, addresses, externalRequests, sources: previewSources } = req.body;
    const id = await service.enqueue(req.user!.id, ids, { members, addresses, externalRequests, sources: previewSources });
    res.status(202).json({ success: true, data: { id } });
  }));
router.get('/latest', asyncHandler(async (req: AuthenticatedRequest, res) => {
  res.json({ success: true, data: { id: await service.latest(req.user!.id) } });
}));
router.post('/:batchId/results', validate([
  identifier('batchId'),
  body('page').custom(value => Number.isInteger(value) && value >= 1 && value <= 1000000).withMessage('Pagină invalidă.'),
]), asyncHandler(async (req: AuthenticatedRequest, res) => {
  res.json({ success: true, data: await service.results(req.user!.id, String(req.params.batchId), req.body.page) });
}));
router.put('/jobs/:jobId/pin', validate([
  identifier('jobId'), version, body('source').custom(value => value === 'local' || value === 'tomtom' || value === 'geoapify').withMessage('Sursă invalidă.'),
]), asyncHandler(async (req: AuthenticatedRequest, res) => {
  await service.apply(req.user!.id, String(req.params.jobId), req.body.source, req.body.version);
  res.sendStatus(204);
}));

export default router;
