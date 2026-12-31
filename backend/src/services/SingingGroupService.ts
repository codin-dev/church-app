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
import { ValidationError } from '../utils/errors';
import { ScheduleChangeHooks, scheduleChangeHooks, scheduleWrite } from './scheduleChangeHooks';
import { PUBLISHED_SCHEDULE_REGENERATE_MESSAGE } from './ScheduleService';

export class SingingGroupService {
  private scheduleRepo: ScheduleRepository;

  constructor(
    private repo: SingingGroupRepository = new SingingGroupRepository(),
    private hooks: ScheduleChangeHooks = scheduleChangeHooks,
  ) {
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
    return scheduleWrite(async () => {
      const reconcile = await this.hooks.rosterChanging({ groupId: data.groupId });
      const member = await this.repo.addMember(data);
      await reconcile();
      return member;
    });
  }

  async updateMember(id: number, data: {
    voiceType: string;
    isFloating: boolean;
    serviceRestriction: string | null;
  }): Promise<void> {
    return scheduleWrite(async () => {
      const reconcile = await this.hooks.rosterChanging({ membershipId: id });
      await this.repo.updateMember(id, data);
      await reconcile();
    });
  }

  async removeMember(id: number): Promise<void> {
    return scheduleWrite(async () => {
      const reconcile = await this.hooks.rosterChanging({ membershipId: id });
      await this.repo.removeMember(id);
      await reconcile();
    });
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
    return scheduleWrite(async () => {
      const reconcile = await this.hooks.statusChanging('singing', id, status);
      await this.repo.updateScheduleStatus(id, status);
      await reconcile();
    });
  }

  async deleteSchedule(id: number): Promise<void> {
    return scheduleWrite(async () => {
      const reconcile = await this.hooks.deleting('singing', id);
      await this.repo.deleteSchedule(id);
      await reconcile();
    });
  }

  // ========== Slot Operations ==========

  async updateSlotGroup(slotId: number, groupId: number): Promise<void> {
    return scheduleWrite(async () => {
      const reconcile = await this.hooks.touching({ kind: 'singingSlot', id: slotId });
      await this.repo.updateSlotGroup(slotId, groupId);
      await reconcile();
    });
  }

  async createManualOverride(_scheduleId: number, data: {
    slotId: number;
    originalMemberId: number;
    replacementMemberId: number | null;
  }): Promise<SingingGroupSlotOverride> {
    return scheduleWrite(async () => {
      const reconcile = await this.hooks.touching({ kind: 'singingSlot', id: data.slotId });
      const override = await this.repo.createManualOverride({
        slotId: data.slotId,
        originalMemberId: data.originalMemberId,
        replacementMemberId: data.replacementMemberId,
        reason: 'Înlocuire manuală',
      });
      await reconcile();
      return override;
    });
  }

  async deleteOverride(overrideId: number): Promise<void> {
    return scheduleWrite(async () => {
      const reconcile = await this.hooks.touching({ kind: 'singingOverride', id: overrideId });
      await this.repo.deleteOverride(overrideId);
      await reconcile();
    });
  }

  async addSlotExtra(slotId: number, memberId: number) {
    return scheduleWrite(async () => {
      const reconcile = await this.hooks.touching({ kind: 'singingSlot', id: slotId });
      const extra = await this.repo.addSlotExtra(slotId, memberId);
      await reconcile();
      return extra;
    });
  }

  async deleteSlotExtra(extraId: number): Promise<void> {
    return scheduleWrite(async () => {
      const reconcile = await this.hooks.touching({ kind: 'singingExtra', id: extraId });
      await this.repo.deleteSlotExtra(extraId);
      await reconcile();
    });
  }

  // ========== Generation ==========

  async generateSlots(scheduleId: number): Promise<SingingGroupGenerationOutput> {
    // 1. Load schedule
    const schedule = await this.repo.findScheduleById(scheduleId);
    if (!schedule) {
      throw new Error('Singing group schedule not found');
    }
    if (schedule.status === 'published') throw new ValidationError(PUBLISHED_SCHEDULE_REGENERATE_MESSAGE);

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
