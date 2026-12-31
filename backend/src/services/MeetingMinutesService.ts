import { inTransaction } from '../access/transaction';
import { notifyApprovers } from './approvalNotifier';
import {
  MeetingMinutesRepository,
  MeetingMinute,
  MeetingParticipant,
  MeetingTopic,
  UpdateMeetingMinuteData,
  CreateTopicData,
} from '../repositories/MeetingMinutesRepository';
import { MemberRepository } from '../repositories/MemberRepository';
import { SettingsService } from './SettingsService';
import { NotFoundError, ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';
import { pdfGenerator } from '../utils/pdfGenerator';
import { format } from 'date-fns';
import { ro } from 'date-fns/locale';
import path from 'path';

const logger = new Logger('MeetingMinutesService');

const MEETING_TYPES = ['committee', 'general_assembly', 'other'] as const;

// Service-level input type without meeting_number (auto-generated)
export interface CreateMeetingMinuteInput {
  meeting_date: Date;
  location?: string;
  meeting_type: 'committee' | 'general_assembly' | 'other';
  custom_meeting_type?: string;
  is_regular?: boolean;
  presided_by_member_id?: number;
  secretary_member_id?: number;
  open_issues?: string;
  committee_id?: number;
  created_by: number;
}

export class MeetingMinutesService {
  private meetingMinutesRepository: MeetingMinutesRepository;
  private memberRepository: MemberRepository;
  private settingsService: SettingsService;

  constructor() {
    this.meetingMinutesRepository = new MeetingMinutesRepository();
    this.memberRepository = new MemberRepository();
    this.settingsService = new SettingsService();
  }

  // ========================================================================
  // Meeting Minutes CRUD
  // ========================================================================

  async getNextMeetingNumber(): Promise<string> {
    return this.meetingMinutesRepository.getNextMeetingNumber();
  }

  async createMeetingMinute(data: CreateMeetingMinuteInput): Promise<MeetingMinute> {
    // Validate meeting type
    if (!MEETING_TYPES.includes(data.meeting_type)) {
      throw new ValidationError(
        `Tip de ședință invalid. Tipuri valide: ${MEETING_TYPES.join(', ')}`
      );
    }

    // If meeting_type is 'other', custom_meeting_type is required
    if (data.meeting_type === 'other' && !data.custom_meeting_type) {
      throw new ValidationError(
        'Pentru tipul "other", custom_meeting_type este obligatoriu'
      );
    }

    // If meeting_type is 'committee', committee_id is required
    if (data.meeting_type === 'committee' && !data.committee_id) {
      throw new ValidationError(
        'Pentru tipul "committee", committee_id este obligatoriu'
      );
    }

    // Validate presided_by_member_id if provided
    if (data.presided_by_member_id) {
      const presidedByMember = await this.memberRepository.findById(data.presided_by_member_id);
      if (!presidedByMember) {
        throw new NotFoundError('Membrul care prezidează nu a fost găsit');
      }
    }

    // Validate secretary_member_id if provided
    if (data.secretary_member_id) {
      const secretaryMember = await this.memberRepository.findById(data.secretary_member_id);
      if (!secretaryMember) {
        throw new NotFoundError('Membrul secretar nu a fost găsit');
      }
    }

    // Generate meeting number automatically
    const meetingNumber = await this.meetingMinutesRepository.generateMeetingNumber();

    const meetingMinute = await inTransaction(async () => {
      const meetingMinute = await this.meetingMinutesRepository.create({
        ...data,
        meeting_number: meetingNumber,
      });

      await notifyApprovers('minutes');
      return meetingMinute;
    });
    logger.info('Meeting minute created', {
      id: meetingMinute.id,
      meeting_number: meetingMinute.meeting_number,
      meeting_type: meetingMinute.meeting_type,
      created_by: data.created_by,
    });

    return meetingMinute;
  }

  async getMeetingMinuteById(id: number): Promise<MeetingMinute> {
    const meetingMinute = await this.meetingMinutesRepository.findById(id);

    if (!meetingMinute) {
      throw new NotFoundError('Procesul verbal nu a fost găsit');
    }

    return meetingMinute;
  }

  async getMeetingMinuteByNumber(meetingNumber: string): Promise<MeetingMinute> {
    const meetingMinute = await this.meetingMinutesRepository.findByNumber(meetingNumber);

    if (!meetingMinute) {
      throw new NotFoundError('Procesul verbal nu a fost găsit');
    }

    return meetingMinute;
  }

  async getAllMeetingMinutes(filters?: {
    status?: 'draft' | 'approved';
    meeting_type?: string;
    committee_id?: number;
    from_date?: Date;
    to_date?: Date;
  }): Promise<MeetingMinute[]> {
    return this.meetingMinutesRepository.findAll(filters);
  }

  async updateMeetingMinute(
    id: number,
    data: UpdateMeetingMinuteData,
    userId: number
  ): Promise<MeetingMinute> {
    const meetingMinute = await this.meetingMinutesRepository.findById(id);

    if (!meetingMinute) {
      throw new NotFoundError('Procesul verbal nu a fost găsit');
    }

    // Only drafts can be updated
    if (meetingMinute.status !== 'draft') {
      throw new ValidationError('Doar procesele verbale în draft pot fi modificate');
    }

    // Validate meeting type if being updated
    if (data.meeting_type && !MEETING_TYPES.includes(data.meeting_type)) {
      throw new ValidationError(
        `Tip de ședință invalid. Tipuri valide: ${MEETING_TYPES.join(', ')}`
      );
    }

    // If meeting_type is being changed to 'other', custom_meeting_type must be provided
    if (data.meeting_type === 'other' && !data.custom_meeting_type && !meetingMinute.custom_meeting_type) {
      throw new ValidationError(
        'Pentru tipul "other", custom_meeting_type este obligatoriu'
      );
    }

    // If meeting_type is being changed to 'committee', committee_id must be provided
    if (data.meeting_type === 'committee' && !data.committee_id && !meetingMinute.committee_id) {
      throw new ValidationError(
        'Pentru tipul "committee", committee_id este obligatoriu'
      );
    }

    // Validate presided_by_member_id if being updated
    if (data.presided_by_member_id) {
      const presidedByMember = await this.memberRepository.findById(data.presided_by_member_id);
      if (!presidedByMember) {
        throw new NotFoundError('Membrul care prezidează nu a fost găsit');
      }
    }

    // Validate secretary_member_id if being updated
    if (data.secretary_member_id) {
      const secretaryMember = await this.memberRepository.findById(data.secretary_member_id);
      if (!secretaryMember) {
        throw new NotFoundError('Membrul secretar nu a fost găsit');
      }
    }

    const updated = await this.meetingMinutesRepository.update(id, data);

    logger.info('Meeting minute updated', { id, userId });

    return updated;
  }

  async approveMeetingMinute(id: number, approvedBy: number): Promise<MeetingMinute> {
    const meetingMinute = await this.meetingMinutesRepository.findById(id);

    if (!meetingMinute) {
      throw new NotFoundError('Procesul verbal nu a fost găsit');
    }

    if (meetingMinute.status !== 'draft') {
      throw new ValidationError('Doar procesele verbale în draft pot fi aprobate');
    }

    const approved = await this.meetingMinutesRepository.approve(id, approvedBy);

    logger.info('Meeting minute approved', { id, approvedBy });

    return approved;
  }

  async deleteMeetingMinute(id: number, userId: number): Promise<void> {
    const meetingMinute = await this.meetingMinutesRepository.findById(id);

    if (!meetingMinute) {
      throw new NotFoundError('Procesul verbal nu a fost găsit');
    }

    // Only drafts can be deleted
    if (meetingMinute.status !== 'draft') {
      throw new ValidationError('Doar procesele verbale în draft pot fi șterse');
    }

    await this.meetingMinutesRepository.delete(id);

    logger.info('Meeting minute deleted', { id, userId });
  }

  // ========================================================================
  // Participants Management
  // ========================================================================

  async addParticipant(
    meetingId: number,
    memberId: number,
    present: boolean = true,
    userId: number
  ): Promise<MeetingParticipant> {
    const meetingMinute = await this.meetingMinutesRepository.findById(meetingId);

    if (!meetingMinute) {
      throw new NotFoundError('Procesul verbal nu a fost găsit');
    }

    // Only drafts can have participants added
    if (meetingMinute.status !== 'draft') {
      throw new ValidationError(
        'Doar procesele verbale în draft pot avea participanți adăugați'
      );
    }

    // Validate member exists
    const member = await this.memberRepository.findById(memberId);
    if (!member) {
      throw new NotFoundError('Membrul nu a fost găsit');
    }

    const participant = await this.meetingMinutesRepository.addParticipant(
      meetingId,
      memberId,
      present
    );

    logger.info('Participant added to meeting minute', { meetingId, memberId, present, userId });

    return participant;
  }

  async getParticipants(meetingId: number): Promise<MeetingParticipant[]> {
    const meetingMinute = await this.meetingMinutesRepository.findById(meetingId);

    if (!meetingMinute) {
      throw new NotFoundError('Procesul verbal nu a fost găsit');
    }

    return this.meetingMinutesRepository.getParticipants(meetingId);
  }

  async removeParticipant(
    meetingId: number,
    memberId: number,
    userId: number
  ): Promise<void> {
    const meetingMinute = await this.meetingMinutesRepository.findById(meetingId);

    if (!meetingMinute) {
      throw new NotFoundError('Procesul verbal nu a fost găsit');
    }

    // Only drafts can have participants removed
    if (meetingMinute.status !== 'draft') {
      throw new ValidationError(
        'Doar procesele verbale în draft pot avea participanți eliminați'
      );
    }

    await this.meetingMinutesRepository.removeParticipant(meetingId, memberId);

    logger.info('Participant removed from meeting minute', { meetingId, memberId, userId });
  }

  async clearParticipants(meetingId: number, userId: number): Promise<void> {
    const meetingMinute = await this.meetingMinutesRepository.findById(meetingId);

    if (!meetingMinute) {
      throw new NotFoundError('Procesul verbal nu a fost găsit');
    }

    // Only drafts can have all participants cleared
    if (meetingMinute.status !== 'draft') {
      throw new ValidationError(
        'Doar procesele verbale în draft pot avea toți participanții eliminați'
      );
    }

    await this.meetingMinutesRepository.clearParticipants(meetingId);

    logger.info('All participants cleared from meeting minute', { meetingId, userId });
  }

  // ========================================================================
  // Topics Management
  // ========================================================================

  async createTopic(data: CreateTopicData, userId: number): Promise<MeetingTopic> {
    const meetingMinute = await this.meetingMinutesRepository.findById(data.meeting_id);

    if (!meetingMinute) {
      throw new NotFoundError('Procesul verbal nu a fost găsit');
    }

    // Only drafts can have topics added
    if (meetingMinute.status !== 'draft') {
      throw new ValidationError('Doar procesele verbale în draft pot avea subiecte adăugate');
    }

    // Validate subject and content
    if (!data.subject || data.subject.trim().length === 0) {
      throw new ValidationError('Subiectul este obligatoriu');
    }

    if (!data.content || data.content.trim().length === 0) {
      throw new ValidationError('Conținutul este obligatoriu');
    }

    // Validate responsible_member_id if provided
    if (data.responsible_member_id) {
      const responsibleMember = await this.memberRepository.findById(data.responsible_member_id);
      if (!responsibleMember) {
        throw new NotFoundError('Membrul responsabil nu a fost găsit');
      }
    }

    const topic = await this.meetingMinutesRepository.createTopic(data);

    logger.info('Topic added to meeting minute', {
      meetingId: data.meeting_id,
      topicId: topic.id,
      userId,
    });

    return topic;
  }

  async getTopics(meetingId: number): Promise<MeetingTopic[]> {
    const meetingMinute = await this.meetingMinutesRepository.findById(meetingId);

    if (!meetingMinute) {
      throw new NotFoundError('Procesul verbal nu a fost găsit');
    }

    return this.meetingMinutesRepository.getTopics(meetingId);
  }

  async updateTopic(
    topicId: number,
    data: Partial<CreateTopicData>,
    userId: number
  ): Promise<MeetingTopic> {
    // First, get the topic to find its meeting
    const topics = await this.meetingMinutesRepository.getTopics(
      data.meeting_id || 0
    );
    const topic = topics.find((t) => t.id === topicId);

    if (!topic) {
      throw new NotFoundError('Subiectul nu a fost găsit');
    }

    const meetingMinute = await this.meetingMinutesRepository.findById(topic.meeting_id);

    if (!meetingMinute) {
      throw new NotFoundError('Procesul verbal nu a fost găsit');
    }

    // Only drafts can have topics updated
    if (meetingMinute.status !== 'draft') {
      throw new ValidationError('Doar procesele verbale în draft pot avea subiecte modificate');
    }

    // Validate subject if being updated
    if (data.subject !== undefined && data.subject.trim().length === 0) {
      throw new ValidationError('Subiectul nu poate fi gol');
    }

    // Validate content if being updated
    if (data.content !== undefined && data.content.trim().length === 0) {
      throw new ValidationError('Conținutul nu poate fi gol');
    }

    // Validate responsible_member_id if being updated
    if (data.responsible_member_id) {
      const responsibleMember = await this.memberRepository.findById(data.responsible_member_id);
      if (!responsibleMember) {
        throw new NotFoundError('Membrul responsabil nu a fost găsit');
      }
    }

    const updated = await this.meetingMinutesRepository.updateTopic(topicId, data);

    logger.info('Topic updated', { topicId, meetingId: topic.meeting_id, userId });

    return updated;
  }

  async deleteTopic(topicId: number, meetingId: number, userId: number): Promise<void> {
    const meetingMinute = await this.meetingMinutesRepository.findById(meetingId);

    if (!meetingMinute) {
      throw new NotFoundError('Procesul verbal nu a fost găsit');
    }

    // Only drafts can have topics deleted
    if (meetingMinute.status !== 'draft') {
      throw new ValidationError('Doar procesele verbale în draft pot avea subiecte șterse');
    }

    await this.meetingMinutesRepository.deleteTopic(topicId);

    logger.info('Topic deleted', { topicId, meetingId, userId });
  }

  async clearTopics(meetingId: number, userId: number): Promise<void> {
    const meetingMinute = await this.meetingMinutesRepository.findById(meetingId);

    if (!meetingMinute) {
      throw new NotFoundError('Procesul verbal nu a fost găsit');
    }

    // Only drafts can have all topics cleared
    if (meetingMinute.status !== 'draft') {
      throw new ValidationError(
        'Doar procesele verbale în draft pot avea toate subiectele șterse'
      );
    }

    await this.meetingMinutesRepository.clearTopics(meetingId);

    logger.info('All topics cleared from meeting minute', { meetingId, userId });
  }

  // ========================================================================
  // PDF Generation
  // ========================================================================

  async generatePDF(meetingId: number): Promise<string> {
    const meetingMinute = await this.meetingMinutesRepository.findById(meetingId);

    if (!meetingMinute) {
      throw new NotFoundError('Procesul verbal nu a fost găsit');
    }

    // Only approved minutes can be downloaded as PDF
    if (meetingMinute.status !== 'approved') {
      throw new ValidationError('Doar procesele verbale aprobate pot fi descărcate ca PDF');
    }

    // Fetch related data
    const [participants, topics, settings] = await Promise.all([
      this.meetingMinutesRepository.getParticipants(meetingId),
      this.meetingMinutesRepository.getTopics(meetingId),
      this.settingsService.getSettings(),
    ]);

    // Validate church settings
    if (!settings.church_name || !settings.church_address) {
      throw new ValidationError('Setările bisericii (nume și adresă) nu sunt configurate');
    }

    // Fetch member details for participants and responsible members
    const memberIds = [
      ...participants.map(p => p.member_id),
      ...topics.filter(t => t.responsible_member_id).map(t => t.responsible_member_id!),
      meetingMinute.presided_by_member_id,
      meetingMinute.secretary_member_id,
    ].filter((id): id is number => id !== null);

    const uniqueMemberIds = [...new Set(memberIds)];
    const membersMap = new Map();

    for (const id of uniqueMemberIds) {
      const member = await this.memberRepository.findById(id);
      if (member) {
        membersMap.set(id, `${member.last_name} ${member.first_name}`);
      }
    }

    // Prepare template data
    const templateData = {
      churchName: settings.church_name,
      churchAddress: settings.church_address,
      meetingNumber: meetingMinute.meeting_number,
      meetingDate: format(new Date(meetingMinute.meeting_date), 'dd MMMM yyyy, HH:mm', { locale: ro }),
      location: meetingMinute.location || 'Nu a fost specificată',
      meetingType: this.getMeetingTypeLabel(meetingMinute.meeting_type, meetingMinute.custom_meeting_type),
      isRegular: meetingMinute.is_regular,
      presidedBy: meetingMinute.presided_by_member_id ? membersMap.get(meetingMinute.presided_by_member_id) : null,
      secretary: meetingMinute.secretary_member_id ? membersMap.get(meetingMinute.secretary_member_id) : null,
      participants: participants.map((p, index) => ({
        order: index + 1,
        name: membersMap.get(p.member_id) || 'Necunoscut',
        present: p.present,
      })),
      topics: topics.map(t => ({
        order: t.topic_order,
        subject: t.subject,
        content: t.content,
        responsibleMember: t.responsible_member_id ? membersMap.get(t.responsible_member_id) : null,
      })),
      openIssues: meetingMinute.open_issues,
      generatedDate: format(new Date(), 'dd MMMM yyyy, HH:mm', { locale: ro }),
    };

    // Generate PDF
    const outputPath = path.join('/tmp', `pv-${meetingMinute.meeting_number.replace(/\//g, '-')}.pdf`);

    await pdfGenerator.generateFromTemplate(
      'meeting_minutes/meeting_minute',
      templateData,
      outputPath
    );

    logger.info('PDF generated', { meetingId, outputPath });

    return outputPath;
  }

  private getMeetingTypeLabel(type: string, customType: string | null): string {
    const types: Record<string, string> = {
      committee: 'Ședință Comitet',
      general_assembly: 'Adunare Generală',
      other: customType || 'Altele',
    };
    return types[type] || type;
  }
}
