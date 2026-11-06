import { Router } from 'express';
import { ProjectController } from '../controllers/ProjectController';
import { ProjectReadController } from '../controllers/ProjectReadController';
import { ProjectContributionController } from '../controllers/ProjectContributionController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validation';
import {
  cidParam, contributionBody, contributionQuery, contributionUpdateBody, idParam, projectBody, projectUpdateBody, stageBody, stageIdParam, stageOrderBody, stageUpdateBody,
} from './projectValidators';

const router = Router();
const controller = new ProjectController();
const reads = new ProjectReadController();
const contributions = new ProjectContributionController();

const view = [authenticate, authorize('view_projects')];
const manage = [authenticate, authorize('manage_projects')];

router.get('/', ...view, reads.adminList);
router.get('/:id', ...view, validate([idParam]), reads.adminDetail);
router.post('/', ...manage, validate(projectBody), controller.create);
router.put('/:id', ...manage, validate([idParam, ...projectUpdateBody]), controller.update);
router.delete('/:id', ...manage, validate([idParam]), controller.remove);
router.post('/:id/stages', ...manage, validate([idParam, ...stageBody]), controller.createStage);
router.put('/:id/stage-order', ...manage, validate([idParam, ...stageOrderBody]), controller.reorderStages);
router.put('/:id/stages/:stageId', ...manage,
  validate([idParam, stageIdParam, ...stageUpdateBody]), controller.updateStage);
router.delete('/:id/stages/:stageId', ...manage, validate([idParam, stageIdParam]), controller.removeStage);

const record = [authenticate, authorize('manage_contributions')];
router.get('/:id/contributions', ...record, validate([idParam, ...contributionQuery]), contributions.list);
router.get('/:id/contributions/:cid', ...record, validate([idParam, cidParam]), contributions.getById);
router.post('/:id/contributions', ...record, validate([idParam, ...contributionBody]), contributions.create);
router.put('/:id/contributions/:cid', ...record,
  validate([idParam, cidParam, ...contributionUpdateBody]), contributions.update);
router.delete('/:id/contributions/:cid', ...record, validate([idParam, cidParam]), contributions.remove);

export default router;
