import { Router } from 'express';
import { SingingController } from '../controllers/SingingController';
import { authenticate, authorize } from '../middleware/auth';

import { PersonalAvailabilityController } from '../controllers/PersonalAvailabilityController';

const router = Router();
const availability = new PersonalAvailabilityController();
const controller = new SingingController();

router.get('/coordinator', authenticate, authorize('manage_singing'), availability.coordinator('singing'));
router.put('/coordinator', authenticate, authorize('manage_singing'), availability.setCoordinator('singing'));

const auth = [authenticate, authorize('manage_singing')];

router.post('/teams/preview', ...auth, controller.previewTeams);
router.post('/teams', ...auth, controller.saveTeams);
router.put('/teams/:scheduleId', ...auth, controller.saveTeams);
router.get('/schedules/list', ...auth, controller.listSchedules);
router.get('/schedules/:scheduleId', ...auth, controller.getSchedule);
router.delete('/schedules/:scheduleId', ...auth, controller.deleteSchedule);
router.put('/schedules/:scheduleId/status', ...auth, controller.updateScheduleStatus);
router.get('/schedules/:scheduleId/export/pdf', ...auth, controller.exportPdf);
router.get('/schedules/:scheduleId/export/image', ...auth, controller.exportImage);

router.get('/singers', ...auth, controller.singers);
router.put('/singers', ...auth, controller.saveSinger);
router.delete('/singers/:id', ...auth, controller.removeSinger);

export default router;
