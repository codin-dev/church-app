import { Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { ScheduleService } from '../services/ScheduleService';
import { generateSchedulePdf, generateSchedulePdfFilename, generateScheduleImage, generateScheduleImageFilename } from '../utils/schedulePdfExport';

export class ScheduleController {
  private service: ScheduleService;

  constructor() {
    this.service = new ScheduleService();
  }

  /**
   * GET /api/v1/schedules
   * List all schedules
   */
  listSchedules = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const schedules = await this.service.listSchedules();
      res.json({ success: true, data: schedules });
    }
  );

  /**
   * POST /api/v1/schedules
   * Create a new schedule
   */
  createSchedule = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { title, start_date, end_date, config } = req.body;
      const userId = (req as any).user.userId ?? req.user!.id;
      const schedule = await this.service.createSchedule(
        { title, start_date, end_date, config },
        userId
      );
      res.status(201).json({ success: true, data: schedule });
    }
  );

  /**
   * GET /api/v1/schedules/role-types
   * List schedule role types
   */
  getRoleTypes = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const roleTypes = await this.service.getRoleTypes();
      res.json({ success: true, data: roleTypes });
    }
  );

  /**
   * GET /api/v1/schedules/unavailabilities
   * Get member unavailabilities
   */
  getUnavailabilities = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { memberIds, startDate, endDate } = req.query;

      const parsedMemberIds = memberIds
        ? (memberIds as string).split(',').map((id) => parseInt(id.trim()))
        : [];

      const unavailabilities = await this.service.getUnavailabilities(
        parsedMemberIds,
        startDate as string,
        endDate as string
      );
      res.json({ success: true, data: unavailabilities });
    }
  );

  /**
   * POST /api/v1/schedules/unavailabilities
   * Set a member unavailability
   */
  setUnavailability = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { member_id, date, reason, service_label } = req.body;
      const userId = (req as any).user.userId ?? req.user!.id;
      const unavailability = await this.service.setUnavailability(
        member_id,
        date,
        reason ?? null,
        userId,
        service_label ?? null
      );
      res.status(201).json({ success: true, data: unavailability });
    }
  );

  /**
   * DELETE /api/v1/schedules/unavailabilities/:memberId/:date
   * Remove a member unavailability
   */
  removeUnavailability = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { memberId, date } = req.params;
      const serviceLabel = req.query.service_label as string | undefined;
      await this.service.removeUnavailability(parseInt(memberId), date, serviceLabel ?? null);
      res.json({ success: true, message: 'Unavailability removed' });
    }
  );

  /**
   * GET /api/v1/schedules/:id
   * Get schedule with slots
   */
  getSchedule = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const schedule = await this.service.getSchedule(parseInt(id));

      if (!schedule) {
        res.status(404).json({ success: false, message: 'Schedule not found' });
        return;
      }

      res.json({ success: true, data: schedule });
    }
  );

  /**
   * POST /api/v1/schedules/:id/generate
   * Generate slots for a draft schedule
   */
  generateSlots = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const schedule = await this.service.generateSlots(parseInt(id));
      res.json({ success: true, data: schedule });
    }
  );

  /**
   * PUT /api/v1/schedules/:id/slots/:slotId
   * Update a single slot
   */
  updateSlot = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id, slotId } = req.params;
      const schedule = await this.service.getSchedule(parseInt(id));
      if (!schedule) {
        res.status(404).json({ success: false, message: 'Programarea nu a fost găsită.' });
        return;
      }
      if (schedule.status !== 'draft') {
        res.status(403).json({ success: false, message: 'Programarea a fost aprobată și nu mai poate fi modificată.' });
        return;
      }
      const { member_id } = req.body;
      await this.service.updateSlot(parseInt(slotId), member_id);
      res.json({ success: true, message: 'Slot updated' });
    }
  );

  /**
   * PUT /api/v1/schedules/:id/status
   * Update schedule status
   */
  updateStatus = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const { status } = req.body;
      await this.service.updateStatus(parseInt(id), status);
      res.json({ success: true, message: 'Status updated' });
    }
  );

  /**
   * GET /api/v1/schedules/:id/export/pdf
   * Export schedule as PDF
   */
  exportPdf = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const schedule = await this.service.getSchedule(parseInt(id));

      if (!schedule) {
        res.status(404).json({ success: false, message: 'Schedule not found' });
        return;
      }

      const pdfBuffer = await generateSchedulePdf(schedule);
      const filename = generateSchedulePdfFilename(schedule);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', pdfBuffer.length);
      res.send(pdfBuffer);
    }
  );

  /**
   * GET /api/v1/schedules/:id/export/image
   * Export schedule as PNG image
   */
  exportImage = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const schedule = await this.service.getSchedule(parseInt(id));

      if (!schedule) {
        res.status(404).json({ success: false, message: 'Schedule not found' });
        return;
      }

      const imageBuffer = await generateScheduleImage(schedule);
      const filename = generateScheduleImageFilename(schedule);

      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', imageBuffer.length);
      res.send(imageBuffer);
    }
  );

  /**
   * DELETE /api/v1/schedules/:id
   * Delete a schedule
   */
  deleteSchedule = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      await this.service.deleteSchedule(parseInt(id));
      res.json({ success: true, message: 'Schedule deleted' });
    }
  );
}
