import { Router } from 'express';
import { ScheduleController } from '../controllers/ScheduleController';
import { ScheduleAIController } from '../controllers/ScheduleAIController';
import { authenticate, authorize } from '../middleware/auth';

import { PersonalAvailabilityController } from '../controllers/PersonalAvailabilityController';

const router = Router();
const availability = new PersonalAvailabilityController();
const controller = new ScheduleController();

router.get('/coordinator', authenticate, authorize('manage_schedules'), availability.coordinator('preaching'));
router.put('/coordinator', authenticate, authorize('manage_schedules'), availability.setCoordinator('preaching'));
const aiController = new ScheduleAIController();

// Static routes MUST be before parameterized routes to avoid conflicts

// GET /api/v1/schedules
router.get(
  '/',
  authenticate,
  authorize('manage_schedules'),
  controller.listSchedules
);

// POST /api/v1/schedules
router.post(
  '/',
  authenticate,
  authorize('manage_schedules'),
  controller.createSchedule
);

// GET /api/v1/schedules/role-types
router.get(
  '/role-types',
  authenticate,
  authorize('manage_schedules'),
  controller.getRoleTypes
);

// GET /api/v1/schedules/unavailabilities
router.get(
  '/unavailabilities',
  authenticate,
  authorize('manage_schedules'),
  controller.getUnavailabilities
);

// POST /api/v1/schedules/unavailabilities
router.post(
  '/unavailabilities',
  authenticate,
  authorize('manage_schedules'),
  controller.setUnavailability
);

// DELETE /api/v1/schedules/unavailabilities/:memberId/:date
router.delete(
  '/unavailabilities/:memberId/:date',
  authenticate,
  authorize('manage_schedules'),
  controller.removeUnavailability
);

// Export routes MUST be before /:id to avoid conflicts

// GET /api/v1/schedules/:id/export/pdf
router.get(
  '/:id/export/pdf',
  authenticate,
  authorize('manage_schedules'),
  controller.exportPdf
);

// GET /api/v1/schedules/:id/export/image
router.get(
  '/:id/export/image',
  authenticate,
  authorize('manage_schedules'),
  controller.exportImage
);

// Parameterized routes AFTER static routes

// GET /api/v1/schedules/:id
router.get(
  '/:id',
  authenticate,
  authorize('manage_schedules'),
  controller.getSchedule
);

// POST /api/v1/schedules/:id/generate
router.post(
  '/:id/generate',
  authenticate,
  authorize('manage_schedules'),
  controller.generateSlots
);

// POST /api/v1/schedules/:id/chat
router.post(
  '/:id/chat',
  authenticate,
  authorize('manage_schedules'),
  aiController.chat
);

// GET /api/v1/schedules/:id/chat/history
router.get(
  '/:id/chat/history',
  authenticate,
  authorize('manage_schedules'),
  aiController.getHistory
);

// POST /api/v1/schedules/:id/chat/save
router.post(
  '/:id/chat/save',
  authenticate,
  authorize('manage_schedules'),
  aiController.saveMessage
);

// DELETE /api/v1/schedules/:id/chat/history
router.delete(
  '/:id/chat/history',
  authenticate,
  authorize('manage_schedules'),
  aiController.clearHistory
);

// PUT /api/v1/schedules/:id/slots/:slotId
router.put(
  '/:id/slots/:slotId',
  authenticate,
  authorize('manage_schedules'),
  controller.updateSlot
);

// PUT /api/v1/schedules/:id/status
router.put(
  '/:id/status',
  authenticate,
  authorize('manage_schedules'),
  controller.updateStatus
);

// DELETE /api/v1/schedules/:id
router.delete(
  '/:id',
  authenticate,
  authorize('manage_schedules'),
  controller.deleteSchedule
);

export default router;
