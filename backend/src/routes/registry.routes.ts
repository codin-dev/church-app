import { Router } from 'express';
import { RegistryController } from '../controllers/RegistryController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validation';
import {
  cancelBody, entryIdParam, listQuery, startNumberBody, takeNumberBody, updateTextBody, yearParam,
} from './registryValidators';

const router = Router();
const controller = new RegistryController();

const canView = [authenticate, authorize('view_document_registry')];
const canTake = [authenticate, authorize('take_registry_numbers')];
const canCancel = [authenticate, authorize('cancel_registry_numbers')];
const canManage = [authenticate, authorize('manage_document_registry')];

// Year routes come before `/:id` so "years" is never read as an id.
router.get('/years', ...canView, controller.listYears);
router.put('/years/:year/start', ...canManage, validate([yearParam, ...startNumberBody]), controller.setStartNumber);
router.post('/years/:year/close', ...canManage, validate([yearParam]), controller.closeYear);
router.get('/years/:year/pdf', ...canView, validate([yearParam]), controller.downloadYearPdf);

router.get('/', ...canView, validate(listQuery), controller.list);
router.post('/', ...canTake, validate(takeNumberBody), controller.takeNumber);
router.patch('/:id', ...canTake, validate([entryIdParam, ...updateTextBody]), controller.updateText);
router.post('/:id/cancel', ...canCancel, validate([entryIdParam, ...cancelBody]), controller.cancel);

export default router;
