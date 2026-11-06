import { Router } from 'express';
import { SingingGroupController } from '../controllers/SingingGroupController';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
const controller = new SingingGroupController();

const auth = [authenticate, authorize('manage_singing_groups')];

// Programari - MUST be before /:id to avoid conflict
router.get('/schedules/list', ...auth, controller.listSchedules);
router.post('/schedules', ...auth, controller.createSchedule);
router.get('/schedules/:scheduleId', ...auth, controller.getSchedule);
router.delete('/schedules/:scheduleId', ...auth, controller.deleteSchedule);
router.put('/schedules/:scheduleId/status', ...auth, controller.updateScheduleStatus);
router.post('/schedules/:scheduleId/generate', ...auth, controller.generateSlots);
router.put('/schedules/:scheduleId/slots/:slotId', ...auth, controller.updateSlotGroup);
router.post('/schedules/:scheduleId/overrides', ...auth, controller.createManualOverride);
router.delete('/schedules/:scheduleId/overrides/:overrideId', ...auth, controller.deleteOverride);
router.post('/schedules/:scheduleId/extras', ...auth, controller.addSlotExtra);
router.delete('/schedules/:scheduleId/extras/:extraId', ...auth, controller.deleteSlotExtra);
router.get('/schedules/:scheduleId/export/pdf', ...auth, controller.exportPdf);
router.get('/schedules/:scheduleId/export/image', ...auth, controller.exportImage);

// Trupe
router.get('/', ...auth, controller.listGroups);
router.post('/', ...auth, controller.createGroup);
router.get('/:id', ...auth, controller.getGroup);
router.put('/:id', ...auth, controller.updateGroup);
router.delete('/:id', ...auth, controller.deleteGroup);

// Group members
router.post('/:id/members', ...auth, controller.addMember);
router.put('/:id/members/:memberId', ...auth, controller.updateMember);
router.delete('/:id/members/:memberId', ...auth, controller.removeMember);

export default router;
