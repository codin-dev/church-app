import { db } from '../access/transaction';

// --- Interfaces ---

export interface SingingGroup {
  id: number;
  name: string;
  description: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface SingingGroupMember {
  id: number;
  singing_group_id: number;
  member_id: number;
  voice_type: 'lead' | 'backup';
  is_floating: boolean;
  service_restriction: string | null;
  created_at: Date;
  member_name: string;
  gender: string;
}

export interface SingingGroupWithMembers extends SingingGroup {
  members: SingingGroupMember[];
}

export interface SingingGroupSchedule {
  id: number;
  title: string;
  start_date: string;
  end_date: string;
  config: Record<string, unknown>;
  status: string;
  created_by: number;
  created_at: Date;
  updated_at: Date;
}

export interface SingingGroupScheduleListItem extends SingingGroupSchedule {
  created_by_name: string;
}

export interface SingingGroupSlot {
  id: number;
  schedule_id: number;
  slot_date: string;
  service_label: string;
  singing_group_id: number;
  slot_order: number;
  created_at: Date;
  group_name: string;
}

export interface SingingGroupSlotOverride {
  id: number;
  slot_id: number;
  original_member_id: number;
  replacement_member_id: number | null;
  reason: string | null;
  created_at: Date;
  original_member_name: string;
  replacement_member_name: string | null;
  original_voice_type: string;
}

export interface SingingGroupSlotExtra {
  id: number;
  slot_id: number;
  member_id: number;
  member_name: string;
  reason: string | null;
  created_at: Date;
}

// --- Repository ---

export class SingingGroupRepository {

  // ========== Groups CRUD ==========

  async findAllGroups(): Promise<SingingGroupWithMembers[]> {
    const groupsResult = await db().query(
      'SELECT * FROM singing_groups ORDER BY name'
    );
    const groups: SingingGroupWithMembers[] = groupsResult.rows.map((g: SingingGroup) => ({
      ...g,
      members: [],
    }));

    if (groups.length === 0) return groups;

    const membersResult = await db().query(
      `SELECT sgm.*, m.full_name as member_name, m.gender
       FROM singing_group_members sgm
       JOIN members m ON sgm.member_id = m.id
       ORDER BY sgm.voice_type DESC, m.full_name`
    );

    const groupMap = new Map<number, SingingGroupWithMembers>();
    for (const g of groups) {
      groupMap.set(g.id, g);
    }

    for (const member of membersResult.rows) {
      const group = groupMap.get(member.singing_group_id);
      if (group) {
        group.members.push(member);
      }
    }

    return groups;
  }

  async findGroupById(id: number): Promise<SingingGroupWithMembers | null> {
    const groupResult = await db().query(
      'SELECT * FROM singing_groups WHERE id = $1',
      [id]
    );

    if (groupResult.rows.length === 0) return null;

    const group = groupResult.rows[0];

    const membersResult = await db().query(
      `SELECT sgm.*, m.full_name as member_name, m.gender
       FROM singing_group_members sgm
       JOIN members m ON sgm.member_id = m.id
       WHERE sgm.singing_group_id = $1
       ORDER BY sgm.voice_type DESC, m.full_name`,
      [id]
    );

    return {
      ...group,
      members: membersResult.rows,
    };
  }

  async createGroup(data: { name: string; description?: string }): Promise<SingingGroup> {
    const result = await db().query(
      `INSERT INTO singing_groups (name, description)
       VALUES ($1, $2)
       RETURNING *`,
      [data.name, data.description ?? null]
    );
    return result.rows[0];
  }

  async updateGroup(id: number, data: { name: string; description?: string }): Promise<SingingGroup> {
    const result = await db().query(
      `UPDATE singing_groups SET name = $1, description = $2, updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [data.name, data.description ?? null, id]
    );
    if (result.rowCount === 0) {
      throw new Error('Singing group not found');
    }
    return result.rows[0];
  }

  async deleteGroup(id: number): Promise<void> {
    const result = await db().query(
      'DELETE FROM singing_groups WHERE id = $1',
      [id]
    );
    if (result.rowCount === 0) {
      throw new Error('Singing group not found');
    }
  }

  // ========== Members ==========

  async addMember(data: {
    groupId: number;
    memberId: number;
    voiceType: string;
    isFloating: boolean;
    serviceRestriction: string | null;
  }): Promise<SingingGroupMember> {
    const result = await db().query(
      `INSERT INTO singing_group_members (singing_group_id, member_id, voice_type, is_floating, service_restriction)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [data.groupId, data.memberId, data.voiceType, data.isFloating, data.serviceRestriction]
    );
    return result.rows[0];
  }

  async updateMember(id: number, data: {
    voiceType: string;
    isFloating: boolean;
    serviceRestriction: string | null;
  }): Promise<void> {
    const result = await db().query(
      `UPDATE singing_group_members
       SET voice_type = $1, is_floating = $2, service_restriction = $3
       WHERE id = $4`,
      [data.voiceType, data.isFloating, data.serviceRestriction, id]
    );
    if (result.rowCount === 0) {
      throw new Error('Singing group member not found');
    }
  }

  async removeMember(id: number): Promise<void> {
    const result = await db().query(
      'DELETE FROM singing_group_members WHERE id = $1',
      [id]
    );
    if (result.rowCount === 0) {
      throw new Error('Singing group member not found');
    }
  }

  // ========== Schedules CRUD ==========

  async findAllSchedules(): Promise<SingingGroupScheduleListItem[]> {
    const result = await db().query(
      `SELECT sgs.*,
              COALESCE(m.full_name, u.email, 'Unknown') as created_by_name
       FROM singing_group_schedules sgs
       LEFT JOIN users u ON sgs.created_by = u.id
       LEFT JOIN members m ON u.member_id = m.id
       ORDER BY sgs.created_at DESC`
    );
    return result.rows;
  }

  async findScheduleById(id: number): Promise<
    (SingingGroupSchedule & { slots: SingingGroupSlot[]; overrides: SingingGroupSlotOverride[]; extras: SingingGroupSlotExtra[] }) | null
  > {
    const scheduleResult = await db().query(
      'SELECT * FROM singing_group_schedules WHERE id = $1',
      [id]
    );

    if (scheduleResult.rows.length === 0) return null;

    const schedule = scheduleResult.rows[0];

    const slotsResult = await db().query(
      `SELECT sgs.*, sg.name as group_name
       FROM singing_group_slots sgs
       JOIN singing_groups sg ON sgs.singing_group_id = sg.id
       WHERE sgs.schedule_id = $1
       ORDER BY sgs.slot_date ASC, sgs.service_label, sgs.slot_order`,
      [id]
    );

    const slots: SingingGroupSlot[] = slotsResult.rows;
    const slotIds = slots.map((s) => s.id);

    let overrides: SingingGroupSlotOverride[] = [];
    let extras: SingingGroupSlotExtra[] = [];
    if (slotIds.length > 0) {
      const placeholders = slotIds.map((_, i) => `$${i + 1}`).join(', ');
      const overridesResult = await db().query(
        `SELECT sgo.*,
                m1.full_name as original_member_name,
                m2.full_name as replacement_member_name,
                sgm.voice_type as original_voice_type
         FROM singing_group_slot_overrides sgo
         JOIN members m1 ON sgo.original_member_id = m1.id
         LEFT JOIN members m2 ON sgo.replacement_member_id = m2.id
         JOIN singing_group_members sgm ON sgm.member_id = sgo.original_member_id
            AND sgm.singing_group_id = (
              SELECT singing_group_id FROM singing_group_slots WHERE id = sgo.slot_id
            )
         WHERE sgo.slot_id IN (${placeholders})
         ORDER BY sgo.slot_id`,
        slotIds
      );
      overrides = overridesResult.rows;

      const extrasResult = await db().query(
        `SELECT sge.*, m.full_name as member_name
         FROM singing_group_slot_extras sge
         JOIN members m ON sge.member_id = m.id
         WHERE sge.slot_id IN (${placeholders})
         ORDER BY sge.slot_id, m.full_name`,
        slotIds
      );
      extras = extrasResult.rows;
    }

    return {
      ...schedule,
      slots,
      overrides,
      extras,
    };
  }

  async createSchedule(data: {
    title: string;
    start_date: string;
    end_date: string;
    config: Record<string, unknown>;
    created_by: number;
  }): Promise<SingingGroupSchedule> {
    const result = await db().query(
      `INSERT INTO singing_group_schedules (title, start_date, end_date, config, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [data.title, data.start_date, data.end_date, JSON.stringify(data.config), data.created_by]
    );
    return result.rows[0];
  }

  async updateScheduleStatus(id: number, status: string): Promise<void> {
    const result = await db().query(
      `UPDATE singing_group_schedules SET status = $1, updated_at = NOW() WHERE id = $2`,
      [status, id]
    );
    if (result.rowCount === 0) {
      throw new Error('Singing group schedule not found');
    }
  }

  async deleteSchedule(id: number): Promise<void> {
    const result = await db().query(
      'DELETE FROM singing_group_schedules WHERE id = $1',
      [id]
    );
    if (result.rowCount === 0) {
      throw new Error('Singing group schedule not found');
    }
  }

  // ========== Slots / Overrides ==========

  async createSlots(
    scheduleId: number,
    slots: { slotDate: string; serviceLabel: string; groupId: number; slotOrder: number }[]
  ): Promise<void> {
    if (slots.length === 0) return;

    const values: unknown[] = [];
    const placeholders: string[] = [];
    let paramIndex = 1;

    for (const slot of slots) {
      placeholders.push(
        `($${paramIndex}, $${paramIndex + 1}, $${paramIndex + 2}, $${paramIndex + 3}, $${paramIndex + 4})`
      );
      values.push(scheduleId, slot.slotDate, slot.serviceLabel, slot.groupId, slot.slotOrder);
      paramIndex += 5;
    }

    await db().query(
      `INSERT INTO singing_group_slots (schedule_id, slot_date, service_label, singing_group_id, slot_order)
       VALUES ${placeholders.join(', ')}`,
      values
    );
  }

  async createOverrides(
    overrides: { slotId: number; originalMemberId: number; replacementMemberId: number | null; reason: string | null }[]
  ): Promise<void> {
    if (overrides.length === 0) return;

    const values: unknown[] = [];
    const placeholders: string[] = [];
    let paramIndex = 1;

    for (const ov of overrides) {
      placeholders.push(
        `($${paramIndex}, $${paramIndex + 1}, $${paramIndex + 2}, $${paramIndex + 3})`
      );
      values.push(ov.slotId, ov.originalMemberId, ov.replacementMemberId, ov.reason);
      paramIndex += 4;
    }

    await db().query(
      `INSERT INTO singing_group_slot_overrides (slot_id, original_member_id, replacement_member_id, reason)
       VALUES ${placeholders.join(', ')}`,
      values
    );
  }

  async deleteSlotsBySchedule(scheduleId: number): Promise<void> {
    await db().query(
      'DELETE FROM singing_group_slots WHERE schedule_id = $1',
      [scheduleId]
    );
  }

  async createManualOverride(data: {
    slotId: number;
    originalMemberId: number;
    replacementMemberId: number | null;
    reason: string | null;
  }): Promise<SingingGroupSlotOverride> {
    const result = await db().query(
      `INSERT INTO singing_group_slot_overrides (slot_id, original_member_id, replacement_member_id, reason)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (slot_id, original_member_id)
       DO UPDATE SET replacement_member_id = $3, reason = $4
       RETURNING *`,
      [data.slotId, data.originalMemberId, data.replacementMemberId, data.reason]
    );
    return result.rows[0];
  }

  async deleteOverride(overrideId: number): Promise<void> {
    const result = await db().query(
      'DELETE FROM singing_group_slot_overrides WHERE id = $1',
      [overrideId]
    );
    if (result.rowCount === 0) {
      throw new Error('Override not found');
    }
  }

  async updateSlotGroup(slotId: number, groupId: number): Promise<void> {
    const result = await db().query(
      'UPDATE singing_group_slots SET singing_group_id = $1 WHERE id = $2',
      [groupId, slotId]
    );
    if (result.rowCount === 0) {
      throw new Error('Singing group slot not found');
    }
  }

  // ========== Slot Extras ==========

  async addSlotExtra(slotId: number, memberId: number): Promise<SingingGroupSlotExtra> {
    const result = await db().query(
      `INSERT INTO singing_group_slot_extras (slot_id, member_id, reason)
       VALUES ($1, $2, 'Adăugat manual')
       ON CONFLICT (slot_id, member_id) DO NOTHING
       RETURNING *`,
      [slotId, memberId]
    );
    if (result.rows.length === 0) {
      // Already exists, return existing
      const existing = await db().query(
        `SELECT sge.*, m.full_name as member_name
         FROM singing_group_slot_extras sge
         JOIN members m ON sge.member_id = m.id
         WHERE sge.slot_id = $1 AND sge.member_id = $2`,
        [slotId, memberId]
      );
      return existing.rows[0];
    }
    // Fetch with member_name
    const withName = await db().query(
      `SELECT sge.*, m.full_name as member_name
       FROM singing_group_slot_extras sge
       JOIN members m ON sge.member_id = m.id
       WHERE sge.id = $1`,
      [result.rows[0].id]
    );
    return withName.rows[0];
  }

  async deleteSlotExtra(extraId: number): Promise<void> {
    const result = await db().query(
      'DELETE FROM singing_group_slot_extras WHERE id = $1',
      [extraId]
    );
    if (result.rowCount === 0) {
      throw new Error('Slot extra not found');
    }
  }

  // ========== AI Messages ==========

  async saveAIMessage(scheduleId: number, role: string, content: string): Promise<void> {
    await db().query(
      `INSERT INTO singing_group_ai_messages (schedule_id, role, content)
       VALUES ($1, $2, $3)`,
      [scheduleId, role, content]
    );
  }

  async getAIMessages(scheduleId: number): Promise<Array<{ id: number; role: string; content: string; created_at: Date }>> {
    const result = await db().query(
      `SELECT id, role, content, created_at FROM singing_group_ai_messages
       WHERE schedule_id = $1
       ORDER BY created_at ASC`,
      [scheduleId]
    );
    return result.rows;
  }

  async clearAIMessages(scheduleId: number): Promise<void> {
    await db().query(
      'DELETE FROM singing_group_ai_messages WHERE schedule_id = $1',
      [scheduleId]
    );
  }
}
