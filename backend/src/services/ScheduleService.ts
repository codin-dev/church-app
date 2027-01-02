import { ScheduleRepository, Schedule, ScheduleSlot, ScheduleListItem, MemberUnavailability, ScheduleRoleType } from '../repositories/ScheduleRepository';
import { generateSchedule, GenerationInput, UnavailabilityEntry } from '../utils/scheduleGenerator';
import { formatDateISO } from '../utils/dateUtils';
import { ValidationError } from '../utils/errors';
import { ScheduleChangeHooks, scheduleChangeHooks, scheduleWrite } from './scheduleChangeHooks';

export const PUBLISHED_SCHEDULE_REGENERATE_MESSAGE = 'Programarea este publicată. Treceți-o în ciornă înainte de a o genera din nou.';

export class ScheduleService {
  constructor(
    private scheduleRepository: ScheduleRepository = new ScheduleRepository(),
    private hooks: ScheduleChangeHooks = scheduleChangeHooks,
  ) {}

  async listSchedules(): Promise<ScheduleListItem[]> {
    return this.scheduleRepository.findAll();
  }

  async getSchedule(id: number): Promise<(Schedule & { slots: ScheduleSlot[] }) | null> {
    return this.scheduleRepository.findById(id);
  }

  async createSchedule(
    data: { title: string; start_date: string; end_date: string; config: Record<string, unknown> },
    userId: number
  ): Promise<Schedule> {
    return this.scheduleRepository.create({
      title: data.title,
      start_date: data.start_date,
      end_date: data.end_date,
      config: data.config,
      created_by: userId,
    });
  }

  async generateSlots(scheduleId: number): Promise<(Schedule & { slots: ScheduleSlot[] }) | null> {
    return scheduleWrite(() => this.generateSlotsLocked(scheduleId));
  }

  private async generateSlotsLocked(scheduleId: number) {
    // 1. Get the schedule to read config
    const schedule = await this.scheduleRepository.findById(scheduleId);
    if (!schedule) {
      throw new Error('Schedule not found');
    }
    // People were already told their dates; regenerating would silently change them all
    if (schedule.status === 'published') throw new ValidationError(PUBLISHED_SCHEDULE_REGENERATE_MESSAGE);

    const config = schedule.config as {
      days: { dayOfWeek: number; services: string[] }[];
      roleTypes: { id: number; name: string; countPerService: number }[];
      rules: {
        noSameDay: boolean;
        varyService: boolean;
        maxFrequencyPerMonth: number | null;
      };
      personPool: Record<string, number[]>;
      weights?: Record<string, number>;
    };

    // 2. Collect all member IDs from personPool
    const allMemberIdSet = new Set<number>();
    for (const memberIds of Object.values(config.personPool)) {
      for (const id of memberIds) {
        allMemberIdSet.add(id);
      }
    }
    const allMemberIds = [...allMemberIdSet];

    // 3. Get unavailabilities for all members in the date range
    const unavailabilityRows = await this.scheduleRepository.getUnavailabilities(
      allMemberIds,
      schedule.start_date,
      schedule.end_date
    );

    // 4. Transform unavailabilities into Record<number, UnavailabilityEntry[]>
    const unavailabilities: Record<number, UnavailabilityEntry[]> = {};
    for (const row of unavailabilityRows) {
      const memberId = row.member_id;
      if (!unavailabilities[memberId]) {
        unavailabilities[memberId] = [];
      }
      // Convert date to ISO string (YYYY-MM-DD)
      const dateStr = typeof row.unavailable_date === 'string'
        ? row.unavailable_date.slice(0, 10)
        : new Date(row.unavailable_date).toISOString().slice(0, 10);
      unavailabilities[memberId].push({
        date: dateStr,
        serviceLabel: row.service_label ?? null,
      });
    }

    // 5. Build generation input and call generateSchedule
    const personPool: Record<number, number[]> = {};
    for (const [roleTypeIdStr, memberIds] of Object.entries(config.personPool)) {
      personPool[Number(roleTypeIdStr)] = memberIds;
    }

    // Ensure dates are ISO strings (pg returns Date objects for DATE columns)
    const toDateStr = (d: string | Date): string =>
      typeof d === 'string' ? d.slice(0, 10) : formatDateISO(d);

    // Convert weights keys from string to number
    const numericWeights: Record<number, number> = {};
    if (config.weights) {
      for (const [key, val] of Object.entries(config.weights)) {
        numericWeights[Number(key)] = Number(val);
      }
    }

    const input: GenerationInput = {
      startDate: toDateStr(schedule.start_date),
      endDate: toDateStr(schedule.end_date),
      days: config.days,
      roleTypes: config.roleTypes,
      personPool,
      unavailabilities,
      rules: {
        noSameDay: config.rules.noSameDay ?? true,
        varyService: config.rules.varyService ?? true,
        maxFrequencyPerMonth: config.rules.maxFrequencyPerMonth ?? null,
      },
      weights: Object.keys(numericWeights).length > 0 ? numericWeights : undefined,
    };

    const generatedSlots = generateSchedule(input);

    // 6. Delete old slots and insert new ones
    await this.scheduleRepository.deleteSlotsBySchedule(scheduleId);
    await this.scheduleRepository.createSlots(
      scheduleId,
      generatedSlots.map((slot) => ({
        slotDate: slot.slotDate,
        serviceLabel: slot.serviceLabel,
        roleTypeId: slot.roleTypeId,
        memberId: slot.memberId,
        slotOrder: slot.slotOrder,
      }))
    );

    // 7. Return updated schedule with new slots
    return this.scheduleRepository.findById(scheduleId);
  }

  async updateSlot(slotId: number, memberId: number | null): Promise<void> {
    return scheduleWrite(async () => {
      const reconcile = await this.hooks.touching({ kind: 'preachingSlot', id: slotId });
      await this.scheduleRepository.updateSlot(slotId, memberId);
      await reconcile();
    });
  }

  async updateStatus(id: number, status: string): Promise<void> {
    return scheduleWrite(async () => {
      if (status !== 'published') {
        return this.scheduleRepository.updateStatus(id, status);
      }
      if (await this.scheduleRepository.publish(id)) {
        await this.hooks.published('preaching', id);
      }
    });

  }

  async deleteSchedule(id: number): Promise<void> {
    return scheduleWrite(async () => {
      const reconcile = await this.hooks.deleting('preaching', id);
      await this.scheduleRepository.delete(id);
      await reconcile();
    });
  }

  async getRoleTypes(): Promise<ScheduleRoleType[]> {
    return this.scheduleRepository.getRoleTypes();
  }

  async getUnavailabilities(
    memberIds: number[],
    startDate: string,
    endDate: string
  ): Promise<MemberUnavailability[]> {
    return this.scheduleRepository.getUnavailabilities(memberIds, startDate, endDate);
  }

  async setUnavailability(
    memberId: number,
    date: string,
    reason: string | null,
    userId: number,
    serviceLabel: string | null = null
  ): Promise<MemberUnavailability> {
    return this.scheduleRepository.setUnavailability(memberId, date, reason, userId, serviceLabel);
  }

  async removeUnavailability(memberId: number, date: string, serviceLabel: string | null = null): Promise<void> {
    return this.scheduleRepository.removeUnavailability(memberId, date, serviceLabel);
  }
}
