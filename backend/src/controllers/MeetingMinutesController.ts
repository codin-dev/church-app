import { Response } from 'express';
import { MeetingMinutesService } from '../services/MeetingMinutesService';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { Logger } from '../utils/logger';
import fs from 'fs/promises';
import path from 'path';

const logger = new Logger('MeetingMinutesController');

export class MeetingMinutesController {
  private meetingMinutesService: MeetingMinutesService;

  constructor() {
    this.meetingMinutesService = new MeetingMinutesService();
  }

  // ========================================================================
  // Meeting Minutes CRUD
  // ========================================================================

  getNextMeetingNumber = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const nextNumber = await this.meetingMinutesService.getNextMeetingNumber();

      res.json({
        success: true,
        data: { nextNumber },
      });
    }
  );

  createMeetingMinute = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const {
        meeting_date,
        location,
        meeting_type,
        custom_meeting_type,
        is_regular,
        presided_by_member_id,
        secretary_member_id,
        open_issues,
        committee_id,
      } = req.body;

      const createdBy = req.user!.id;

      const meetingMinute = await this.meetingMinutesService.createMeetingMinute({
        meeting_date: new Date(meeting_date),
        location,
        meeting_type,
        custom_meeting_type,
        is_regular,
        presided_by_member_id,
        secretary_member_id,
        open_issues,
        committee_id,
        created_by: createdBy,
      });

      res.status(201).json({
        success: true,
        message: 'Proces verbal creat cu succes',
        data: meetingMinute,
      });
    }
  );

  getMeetingMinuteById = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;

      const meetingMinute = await this.meetingMinutesService.getMeetingMinuteById(
        parseInt(id)
      );

      res.json({
        success: true,
        data: meetingMinute,
      });
    }
  );

  getMeetingMinuteByNumber = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { meetingNumber } = req.params;

      const meetingMinute = await this.meetingMinutesService.getMeetingMinuteByNumber(
        meetingNumber
      );

      res.json({
        success: true,
        data: meetingMinute,
      });
    }
  );

  getAllMeetingMinutes = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { status, meeting_type, committee_id, from_date, to_date } = req.query;

      const filters: {
        status?: 'draft' | 'approved';
        meeting_type?: string;
        committee_id?: number;
        from_date?: Date;
        to_date?: Date;
      } = {};

      if (status) {
        filters.status = status as 'draft' | 'approved';
      }

      if (meeting_type) {
        filters.meeting_type = meeting_type as string;
      }

      if (committee_id) {
        filters.committee_id = parseInt(committee_id as string);
      }

      if (from_date) {
        filters.from_date = new Date(from_date as string);
      }

      if (to_date) {
        filters.to_date = new Date(to_date as string);
      }

      const meetingMinutes = await this.meetingMinutesService.getAllMeetingMinutes(filters);

      res.json({
        success: true,
        data: meetingMinutes,
      });
    }
  );

  updateMeetingMinute = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const {
        meeting_number,
        meeting_date,
        location,
        meeting_type,
        custom_meeting_type,
        is_regular,
        presided_by_member_id,
        secretary_member_id,
        open_issues,
        committee_id,
      } = req.body;

      const userId = req.user!.id;

      const updateData: {
        meeting_number?: string;
        meeting_date?: Date;
        location?: string;
        meeting_type?: 'committee' | 'general_assembly' | 'other';
        custom_meeting_type?: string;
        is_regular?: boolean;
        presided_by_member_id?: number;
        secretary_member_id?: number;
        open_issues?: string;
        committee_id?: number;
      } = {};

      if (meeting_number !== undefined) updateData.meeting_number = meeting_number;
      if (meeting_date !== undefined) updateData.meeting_date = new Date(meeting_date);
      if (location !== undefined) updateData.location = location;
      if (meeting_type !== undefined) updateData.meeting_type = meeting_type;
      if (custom_meeting_type !== undefined) updateData.custom_meeting_type = custom_meeting_type;
      if (is_regular !== undefined) updateData.is_regular = is_regular;
      if (presided_by_member_id !== undefined) updateData.presided_by_member_id = presided_by_member_id;
      if (secretary_member_id !== undefined) updateData.secretary_member_id = secretary_member_id;
      if (open_issues !== undefined) updateData.open_issues = open_issues;
      if (committee_id !== undefined) updateData.committee_id = committee_id;

      const updatedMeetingMinute = await this.meetingMinutesService.updateMeetingMinute(
        parseInt(id),
        updateData,
        userId
      );

      res.json({
        success: true,
        message: 'Proces verbal actualizat cu succes',
        data: updatedMeetingMinute,
      });
    }
  );

  approveMeetingMinute = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const approvedBy = req.user!.id;

      const approvedMeetingMinute = await this.meetingMinutesService.approveMeetingMinute(
        parseInt(id),
        approvedBy
      );

      res.json({
        success: true,
        message: 'Proces verbal aprobat cu succes',
        data: approvedMeetingMinute,
      });
    }
  );

  deleteMeetingMinute = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const userId = req.user!.id;

      await this.meetingMinutesService.deleteMeetingMinute(parseInt(id), userId);

      res.json({
        success: true,
        message: 'Proces verbal șters cu succes',
      });
    }
  );

  // ========================================================================
  // Participants Management
  // ========================================================================

  addParticipant = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { meetingId } = req.params;
      const { member_id, present } = req.body;
      const userId = req.user!.id;

      const participant = await this.meetingMinutesService.addParticipant(
        parseInt(meetingId),
        member_id,
        present !== undefined ? present : true,
        userId
      );

      res.status(201).json({
        success: true,
        message: 'Participant adăugat cu succes',
        data: participant,
      });
    }
  );

  getParticipants = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { meetingId } = req.params;

      const participants = await this.meetingMinutesService.getParticipants(
        parseInt(meetingId)
      );

      res.json({
        success: true,
        data: participants,
      });
    }
  );

  removeParticipant = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { meetingId, memberId } = req.params;
      const userId = req.user!.id;

      await this.meetingMinutesService.removeParticipant(
        parseInt(meetingId),
        parseInt(memberId),
        userId
      );

      res.json({
        success: true,
        message: 'Participant eliminat cu succes',
      });
    }
  );

  clearParticipants = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { meetingId } = req.params;
      const userId = req.user!.id;

      await this.meetingMinutesService.clearParticipants(parseInt(meetingId), userId);

      res.json({
        success: true,
        message: 'Toți participanții au fost eliminați cu succes',
      });
    }
  );

  // ========================================================================
  // Topics Management
  // ========================================================================

  createTopic = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { meetingId } = req.params;
      const {
        topic_order,
        subject,
        content,
        responsible_member_id,
      } = req.body;
      const userId = req.user!.id;

      const topic = await this.meetingMinutesService.createTopic(
        {
          meeting_id: parseInt(meetingId),
          topic_order,
          subject,
          content,
          responsible_member_id,
        },
        userId
      );

      res.status(201).json({
        success: true,
        message: 'Subiect adăugat cu succes',
        data: topic,
      });
    }
  );

  getTopics = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { meetingId } = req.params;

      const topics = await this.meetingMinutesService.getTopics(parseInt(meetingId));

      res.json({
        success: true,
        data: topics,
      });
    }
  );

  updateTopic = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { meetingId, topicId } = req.params;
      const {
        topic_order,
        subject,
        content,
        responsible_member_id,
      } = req.body;
      const userId = req.user!.id;

      const updateData: {
        meeting_id?: number;
        topic_order?: number;
        subject?: string;
        content?: string;
        responsible_member_id?: number;
      } = { meeting_id: parseInt(meetingId) };

      if (topic_order !== undefined) updateData.topic_order = topic_order;
      if (subject !== undefined) updateData.subject = subject;
      if (content !== undefined) updateData.content = content;
      if (responsible_member_id !== undefined) updateData.responsible_member_id = responsible_member_id;

      const updatedTopic = await this.meetingMinutesService.updateTopic(
        parseInt(topicId),
        updateData,
        userId
      );

      res.json({
        success: true,
        message: 'Subiect actualizat cu succes',
        data: updatedTopic,
      });
    }
  );

  deleteTopic = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { meetingId, topicId } = req.params;
      const userId = req.user!.id;

      await this.meetingMinutesService.deleteTopic(
        parseInt(topicId),
        parseInt(meetingId),
        userId
      );

      res.json({
        success: true,
        message: 'Subiect șters cu succes',
      });
    }
  );

  clearTopics = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { meetingId } = req.params;
      const userId = req.user!.id;

      await this.meetingMinutesService.clearTopics(parseInt(meetingId), userId);

      res.json({
        success: true,
        message: 'Toate subiectele au fost șterse cu succes',
      });
    }
  );

  // ========================================================================
  // PDF Generation
  // ========================================================================

  downloadPDF = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;

      try {
        logger.info('PDF download requested', { meetingId: id, userId: req.user?.id });

        const pdfPath = await this.meetingMinutesService.generatePDF(parseInt(id));

        logger.info('PDF generated successfully', { pdfPath });

        res.download(pdfPath, path.basename(pdfPath), async (err) => {
          if (err) {
            logger.error('Error downloading PDF', err);
          }
          // Clean up temp file
          try {
            await fs.unlink(pdfPath);
            logger.info('PDF temp file cleaned up', { pdfPath });
          } catch (unlinkErr) {
            logger.error('Error deleting temp PDF', unlinkErr as Error);
          }
        });
      } catch (error) {
        logger.error('Error in downloadPDF', error as Error);
        throw error;
      }
    }
  );
}
