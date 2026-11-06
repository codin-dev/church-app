import {
  SingingGroupRepository,
  SingingGroup,
  SingingGroupWithMembers,
  SingingGroupMember,
  SingingGroupSchedule,
  SingingGroupScheduleListItem,
  SingingGroupSlot,
  SingingGroupSlotOverride,
} from '../repositories/SingingGroupRepository';
import { ScheduleRepository } from '../repositories/ScheduleRepository';
import {
  generateSingingGroupSchedule,
  SingingGroupGenerationInput,
  SingingGroupGenerationOutput,
  GroupInput,
} from '../utils/singingGroupGenerator';
import { formatDateISO } from '../utils/dateUtils';

export class SingingGroupService {
  private repo: SingingGroupRepository;
  private scheduleRepo: ScheduleRepository;

  constructor() {
    this.repo = new SingingGroupRepository();
    this.scheduleRepo = new ScheduleRepository();
  }

  // ========== Groups CRUD ==========

  async listGroups(): Promise<SingingGroupWithMembers[]> {
    return this.repo.findAllGroups();
  }

  async getGroup(id: number): Promise<SingingGroupWithMembers | null> {
    return this.repo.findGroupById(id);
  }

  async createGroup(data: { name: string; description?: string }): Promise<SingingGroup> {
    return this.repo.createGroup(data);
  }

  async updateGroup(id: number, data: { name: string; description?: string }): Promise<SingingGroup> {
    return this.repo.updateGroup(id, data);
  }

  async deleteGroup(id: number): Promise<void> {
    return this.repo.deleteGroup(id);
  }

  // ========== Members ==========

  async addMember(data: {
    groupId: number;
    memberId: number;
    voiceType: string;
    isFloating: boolean;
    serviceRestriction: string | null;
  }): Promise<SingingGroupMember> {
    return this.repo.addMember(data);
  }

  async updateMember(id: number, data: {
    voiceType: string;
    isFloating: boolean;
    serviceRestriction: string | null;
  }): Promise<void> {
    return this.repo.updateMember(id, data);
  }

  async removeMember(id: number): Promise<void> {
    return this.repo.removeMember(id);
  }

  // ========== Schedules CRUD ==========

  async listSchedules(): Promise<SingingGroupScheduleListItem[]> {
    return this.repo.findAllSchedules();
  }

  async getSchedule(
    id: number
  ): Promise<(SingingGroupSchedule & { slots: SingingGroupSlot[]; overrides: SingingGroupSlotOverride[] }) | null> {
    return this.repo.findScheduleById(id);
  }

  async createSchedule(
    data: { title: string; start_date: string; end_date: string; config: Record<string, unknown> },
    userId: number
  ): Promise<SingingGroupSchedule> {
    return this.repo.createSchedule({
      title: data.title,
      start_date: data.start_date,
      end_date: data.end_date,
      config: data.config,
      created_by: userId,
    });
  }

  async updateScheduleStatus(id: number, status: string): Promise<void> {
    return this.repo.updateScheduleStatus(id, status);
  }

  async deleteSchedule(id: number): Promise<void> {
    return this.repo.deleteSchedule(id);
  }

  // ========== Slot Operations ==========

  async updateSlotGroup(slotId: number, groupId: number): Promise<void> {
    return this.repo.updateSlotGroup(slotId, groupId);
  }

  async createManualOverride(_scheduleId: number, data: {
    slotId: number;
    originalMemberId: number;
    replacementMemberId: number | null;
  }): Promise<SingingGroupSlotOverride> {
    return this.repo.createManualOverride({
      slotId: data.slotId,
      originalMemberId: data.originalMemberId,
      replacementMemberId: data.replacementMemberId,
      reason: 'Înlocuire manuală',
    });
  }

  async deleteOverride(overrideId: number): Promise<void> {
    return this.repo.deleteOverride(overrideId);
  }

  async addSlotExtra(slotId: number, memberId: number) {
    return this.repo.addSlotExtra(slotId, memberId);
  }

  async deleteSlotExtra(extraId: number): Promise<void> {
    return this.repo.deleteSlotExtra(extraId);
  }

  // ========== Generation ==========

  async generateSlots(scheduleId: number): Promise<SingingGroupGenerationOutput> {
    // 1. Load schedule
    const schedule = await this.repo.findScheduleById(scheduleId);
    if (!schedule) {
      throw new Error('Singing group schedule not found');
    }

    // 2. Load all groups
    const allGroups = await this.repo.findAllGroups();

    // 3. Filter by config.selectedGroupIds if present
    const config = schedule.config as {
      days: { dayOfWeek: number; services: string[] }[];
      selectedGroupIds?: number[];
      rules?: { varyService?: boolean };
    };

    let selectedGroups = allGroups;
    if (config.selectedGroupIds && config.selectedGroupIds.length > 0) {
      const selectedSet = new Set(config.selectedGroupIds);
      selectedGroups = allGroups.filter((g) => selectedSet.has(g.id));
    }

    // 4. Collect all member IDs
    const allMemberIds: number[] = [];
    for (const group of selectedGroups) {
      for (const member of group.members) {
        allMemberIds.push(member.member_id);
      }
    }
    const uniqueMemberIds = [...new Set(allMemberIds)];

    // 5. Get unavailabilities
    const toDateStr = (d: string | Date): string =>
      typeof d === 'string' ? d.slice(0, 10) : formatDateISO(d);

    const unavailabilityRows = await this.scheduleRepo.getUnavailabilities(
      uniqueMemberIds,
      toDateStr(schedule.start_date),
      toDateStr(schedule.end_date)
    );

    // 6. Transform to Record<memberId, entries[]>
    const unavailabilities: Record<number, { date: string; serviceLabel: string | null }[]> = {};
    for (const row of unavailabilityRows) {
      const memberId = row.member_id;
      if (!unavailabilities[memberId]) {
        unavailabilities[memberId] = [];
      }
      const dateStr = typeof row.unavailable_date === 'string'
        ? row.unavailable_date.slice(0, 10)
        : new Date(row.unavailable_date).toISOString().slice(0, 10);
      unavailabilities[memberId].push({
        date: dateStr,
        serviceLabel: row.service_label ?? null,
      });
    }

    // 7. Build generation input
    const groupInputs: GroupInput[] = selectedGroups.map((g) => ({
      id: g.id,
      name: g.name,
      members: g.members.map((m) => ({
        memberId: m.member_id,
        memberName: m.member_name,
        voiceType: m.voice_type,
        isFloating: m.is_floating,
        serviceRestriction: m.service_restriction,
      })),
    }));

    const generationInput: SingingGroupGenerationInput = {
      startDate: toDateStr(schedule.start_date),
      endDate: toDateStr(schedule.end_date),
      days: config.days,
      groups: groupInputs,
      unavailabilities,
      rules: {
        varyService: config.rules?.varyService ?? true,
      },
    };

    const output = generateSingingGroupSchedule(generationInput);

    // 8. Delete old slots, create new ones
    await this.repo.deleteSlotsBySchedule(scheduleId);
    await this.repo.createSlots(
      scheduleId,
      output.slots.map((s) => ({
        slotDate: s.slotDate,
        serviceLabel: s.serviceLabel,
        groupId: s.groupId,
        slotOrder: s.slotOrder,
      }))
    );

    // 9. If overrides exist, reload schedule to get slot IDs and create overrides
    if (output.overrides.length > 0) {
      const reloaded = await this.repo.findScheduleById(scheduleId);
      if (reloaded) {
        // Build a map from (date|service|groupId) -> slotId
        const slotIdMap = new Map<string, number>();
        for (const slot of reloaded.slots) {
          const key = `${typeof slot.slot_date === 'string' ? slot.slot_date.slice(0, 10) : slot.slot_date}|${slot.service_label}|${slot.singing_group_id}`;
          slotIdMap.set(key, slot.id);
        }

        const overrideInserts = output.overrides
          .map((ov) => {
            const key = `${ov.slotDate}|${ov.serviceLabel}|${ov.groupId}`;
            const slotId = slotIdMap.get(key);
            if (!slotId) return null;
            return {
              slotId,
              originalMemberId: ov.originalMemberId,
              replacementMemberId: ov.replacementMemberId,
              reason: ov.reason,
            };
          })
          .filter((o): o is NonNullable<typeof o> => o !== null);

        if (overrideInserts.length > 0) {
          await this.repo.createOverrides(overrideInserts);
        }
      }
    }

    return output;
  }

  // ========== AI Messages ==========

  async saveAIMessage(scheduleId: number, role: string, content: string): Promise<void> {
    return this.repo.saveAIMessage(scheduleId, role, content);
  }

  async getAIMessages(scheduleId: number): Promise<Array<{ id: number; role: string; content: string; created_at: Date }>> {
    return this.repo.getAIMessages(scheduleId);
  }

  async clearAIMessages(scheduleId: number): Promise<void> {
    return this.repo.clearAIMessages(scheduleId);
  }
}
