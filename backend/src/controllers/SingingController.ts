import { SingingTeamService } from '../services/SingingTeamService';
import { Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { SingingService } from '../services/SingingService';
import { generateSingingSchedulePdf, generateSingingSchedulePdfFilename, generateSingingScheduleImage, generateSingingScheduleImageFilename } from '../utils/singingPdfExport';

export class SingingController {
  private service: SingingService;

  constructor() {
    this.service = new SingingService();
  }

  private teams = new SingingTeamService();

  previewTeams = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.teams.preview(req.body.plan) });
  });

  saveTeams = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const id = req.params.scheduleId === undefined ? undefined : Number(req.params.scheduleId);
    const data = await this.teams.save(req.body, req.user!.id, id);
    res.status(id === undefined ? 201 : 200).json({ success: true, data });
  });

  singers = asyncHandler(async (_req, res) => {
    res.json({ success: true, data: await this.service.singers() });
  });

  saveSinger = asyncHandler(async (req, res) => {
    await this.service.saveSinger(req.body);
    res.json({ success: true });
  });

  removeSinger = asyncHandler(async (req, res) => {
    await this.service.removeSinger(Number(req.params.id));
    res.json({ success: true });
  });

  listSchedules = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const schedules = await this.service.listSchedules();
      res.json({ success: true, data: schedules });
    }
  );

  getSchedule = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const scheduleId = parseInt(req.params.scheduleId);
      const schedule = await this.service.getSchedule(scheduleId);
      if (!schedule) {
        res.status(404).json({ success: false, message: 'Programarea nu există.' });
        return;
      }
      const teamView = await this.teams.restore(schedule);
      res.json({ success: true, data: { ...schedule, teamView } });
    }
  );

  deleteSchedule = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const scheduleId = parseInt(req.params.scheduleId);
      await this.service.deleteSchedule(scheduleId);
      res.json({ success: true, message: 'Programarea a fost ștearsă.' });
    }
  );

  updateScheduleStatus = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const scheduleId = parseInt(req.params.scheduleId);
      const { status } = req.body;
      await this.service.updateScheduleStatus(scheduleId, status);
      res.json({ success: true, message: 'Starea programării a fost actualizată.' });
    }
  );

  exportPdf = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const scheduleId = parseInt(req.params.scheduleId);
      const schedule = await this.service.getSchedule(scheduleId);

      if (!schedule) {
        res.status(404).json({ success: false, message: 'Programarea nu există.' });
        return;
      }

      const pdfBuffer = await generateSingingSchedulePdf(schedule);
      const filename = generateSingingSchedulePdfFilename(schedule);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', pdfBuffer.length);
      res.send(pdfBuffer);
    }
  );

  exportImage = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const scheduleId = parseInt(req.params.scheduleId);
      const schedule = await this.service.getSchedule(scheduleId);

      if (!schedule) {
        res.status(404).json({ success: false, message: 'Programarea nu există.' });
        return;
      }

      const imageBuffer = await generateSingingScheduleImage(schedule);
      const filename = generateSingingScheduleImageFilename(schedule);

      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', imageBuffer.length);
      res.send(imageBuffer);
    }
  );
}
