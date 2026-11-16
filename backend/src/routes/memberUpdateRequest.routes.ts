import { Router } from 'express';
import { MemberUpdateRequestController } from '../controllers/MemberUpdateRequestController';
import { authenticate, authorize } from '../middleware/auth';

/**
 * Data update requests, mounted at the API root. The texts are edited with manage_members;
 * the request is sent from a member's record with edit_members.
 */
const router = Router();
const controller = new MemberUpdateRequestController();

const templates = '/member-update-request-templates';
router.get(templates, authenticate, authorize('manage_members'), controller.listTemplates);
router.put(`${templates}/:key`, authenticate, authorize('manage_members'), controller.saveTemplate);
router.post(`${templates}/:key/reset`, authenticate, authorize('manage_members'), controller.resetTemplate);
router.post(`${templates}/:key/preview`, authenticate, authorize('manage_members'), controller.previewTemplate);

export default router;
