import { Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { SingingGroupService } from '../services/SingingGroupService';
import { ScheduleRepository } from '../repositories/ScheduleRepository';
import { generateSingingGroupSchedulePdf, generateSingingGroupSchedulePdfFilename, generateSingingGroupScheduleImage, generateSingingGroupScheduleImageFilename } from '../utils/singingGroupPdfExport';

export class SingingGroupController {
  private service: SingingGroupService;
  private scheduleRepo: ScheduleRepository;

  constructor() {
    this.service = new SingingGroupService();
    this.scheduleRepo = new ScheduleRepository();
  }

  // ========== Groups ==========

  listGroups = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const groups = await this.service.listGroups();
      res.json({ success: true, data: groups });
    }
  );

  getGroup = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const id = parseInt(req.params.id);
      const group = await this.service.getGroup(id);
      if (!group) {
        res.status(404).json({ success: false, message: 'Singing group not found' });
        return;
      }
      res.json({ success: true, data: group });
    }
  );

  createGroup = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { name, description } = req.body;
      const group = await this.service.createGroup({ name, description });
      res.status(201).json({ success: true, data: group });
    }
  );

  updateGroup = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const id = parseInt(req.params.id);
      const { name, description } = req.body;
      const group = await this.service.updateGroup(id, { name, description });
      res.json({ success: true, data: group });
    }
  );

  deleteGroup = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const id = parseInt(req.params.id);
      await this.service.deleteGroup(id);
      res.json({ success: true, message: 'Singing group deleted' });
    }
  );

  // ========== Members ==========

  addMember = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const groupId = parseInt(req.params.id);
      const { member_id, voice_type, is_floating, service_restriction } = req.body;
      const member = await this.service.addMember({
        groupId,
        memberId: member_id,
        voiceType: voice_type,
        isFloating: is_floating ?? false,
        serviceRestriction: service_restriction ?? null,
      });
      res.status(201).json({ success: true, data: member });
    }
  );

  updateMember = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const memberId = parseInt(req.params.memberId);
      const { voice_type, is_floating, service_restriction } = req.body;
      await this.service.updateMember(memberId, {
        voiceType: voice_type,
        isFloating: is_floating ?? false,
        serviceRestriction: service_restriction ?? null,
      });
      res.json({ success: true, message: 'Member updated' });
    }
  );

  removeMember = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const memberId = parseInt(req.params.memberId);
      await this.service.removeMember(memberId);
      res.json({ success: true, message: 'Member removed' });
    }
  );

  // ========== Schedules ==========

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
        res.status(404).json({ success: false, message: 'Schedule not found' });
        return;
      }
      res.json({ success: true, data: schedule });
    }
  );

  createSchedule = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { title, start_date, end_date, config } = req.body;
      const userId = req.user!.id;
      const schedule = await this.service.createSchedule(
        { title, start_date, end_date, config },
        userId
      );
      res.status(201).json({ success: true, data: schedule });
    }
  );

  deleteSchedule = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const scheduleId = parseInt(req.params.scheduleId);
      await this.service.deleteSchedule(scheduleId);
      res.json({ success: true, message: 'Schedule deleted' });
    }
  );

  updateScheduleStatus = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const scheduleId = parseInt(req.params.scheduleId);
      const { status } = req.body;
      await this.service.updateScheduleStatus(scheduleId, status);
      res.json({ success: true, message: 'Schedule status updated' });
    }
  );

  // ========== Generation ==========

  generateSlots = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const scheduleId = parseInt(req.params.scheduleId);
      const output = await this.service.generateSlots(scheduleId);
      res.json({ success: true, data: output });
    }
  );

  // ========== Slot Operations ==========

  updateSlotGroup = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const slotId = parseInt(req.params.slotId);
      const groupId = req.body.singing_group_id ?? req.body.group_id;
      await this.service.updateSlotGroup(slotId, groupId);
      res.json({ success: true, message: 'Slot group updated' });
    }
  );

  // ========== Manual Overrides ==========

  createManualOverride = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const scheduleId = parseInt(req.params.scheduleId);
      const { slot_id, original_member_id, replacement_member_id } = req.body;
      const override = await this.service.createManualOverride(scheduleId, {
        slotId: slot_id,
        originalMemberId: original_member_id,
        replacementMemberId: replacement_member_id ?? null,
      });
      res.status(201).json({ success: true, data: override });
    }
  );

  deleteOverride = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const overrideId = parseInt(req.params.overrideId);
      await this.service.deleteOverride(overrideId);
      res.json({ success: true, message: 'Override deleted' });
    }
  );

  addSlotExtra = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { slot_id, member_id } = req.body;
      const extra = await this.service.addSlotExtra(slot_id, member_id);
      res.status(201).json({ success: true, data: extra });
    }
  );

  deleteSlotExtra = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const extraId = parseInt(req.params.extraId);
      await this.service.deleteSlotExtra(extraId);
      res.json({ success: true, message: 'Extra deleted' });
    }
  );

  exportPdf = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const scheduleId = parseInt(req.params.scheduleId);
      const schedule = await this.service.getSchedule(scheduleId);

      if (!schedule) {
        res.status(404).json({ success: false, message: 'Schedule not found' });
        return;
      }

      const allGroups = await this.service.listGroups();
      const groups = allGroups.map(g => ({
        id: g.id,
        name: g.name,
        members: g.members.map(m => ({
          member_id: m.member_id,
          member_name: m.member_name,
          voice_type: m.voice_type,
          is_floating: m.is_floating,
          service_restriction: m.service_restriction,
        })),
      }));

      // Fetch unavailabilities for all members
      const memberIds = [...new Set(allGroups.flatMap(g => g.members.map(m => m.member_id)))];
      const toDateStr = (d: string | Date) => typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10);
      const startDate = toDateStr(schedule.start_date);
      const endDate = toDateStr(schedule.end_date);
      const unavailabilities = memberIds.length > 0
        ? await this.scheduleRepo.getUnavailabilities(memberIds, startDate, endDate)
        : [];

      const pdfBuffer = await generateSingingGroupSchedulePdf(schedule as any, groups, unavailabilities);
      const filename = generateSingingGroupSchedulePdfFilename(schedule as any);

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
        res.status(404).json({ success: false, message: 'Schedule not found' });
        return;
      }

      const allGroups = await this.service.listGroups();
      const groups = allGroups.map(g => ({
        id: g.id,
        name: g.name,
        members: g.members.map(m => ({
          member_id: m.member_id,
          member_name: m.member_name,
          voice_type: m.voice_type,
          is_floating: m.is_floating,
          service_restriction: m.service_restriction,
        })),
      }));

      const memberIds = [...new Set(allGroups.flatMap(g => g.members.map(m => m.member_id)))];
      const toDateStr = (d: string | Date) => typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10);
      const startDate = toDateStr(schedule.start_date);
      const endDate = toDateStr(schedule.end_date);
      const unavailabilities = memberIds.length > 0
        ? await this.scheduleRepo.getUnavailabilities(memberIds, startDate, endDate)
        : [];

      const imageBuffer = await generateSingingGroupScheduleImage(schedule as any, groups, unavailabilities);
      const filename = generateSingingGroupScheduleImageFilename(schedule as any);

      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', imageBuffer.length);
      res.send(imageBuffer);
    }
  );
}
