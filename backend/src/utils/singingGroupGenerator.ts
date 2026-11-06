/**
 * Singing Group Schedule Generation Algorithm
 *
 * Assigns singing groups to service slots with balanced distribution,
 * and generates overrides for unavailable members.
 */

import { formatDateISO } from './dateUtils';

// --- Interfaces ---

export interface GroupMemberInput {
  memberId: number;
  memberName: string;
  voiceType: 'lead' | 'backup';
  isFloating: boolean;
  serviceRestriction: string | null;
}

export interface GroupInput {
  id: number;
  name: string;
  members: GroupMemberInput[];
}

export interface SingingGroupGenerationInput {
  startDate: string;
  endDate: string;
  days: { dayOfWeek: number; services: string[] }[];
  groups: GroupInput[];
  unavailabilities: Record<number, { date: string; serviceLabel: string | null }[]>;
  rules: {
    varyService: boolean;
  };
}

export interface GeneratedGroupSlot {
  slotDate: string;
  serviceLabel: string;
  groupId: number;
  slotOrder: number;
}

export interface GeneratedOverride {
  slotDate: string;
  serviceLabel: string;
  groupId: number;
  originalMemberId: number;
  replacementMemberId: number | null;
  replacementName: string | null;
  reason: string;
}

export interface SingingGroupGenerationOutput {
  slots: GeneratedGroupSlot[];
  overrides: GeneratedOverride[];
  warnings: string[];
}

// --- Helper Functions ---

function buildServiceSlots(
  startDate: string,
  endDate: string,
  days: SingingGroupGenerationInput['days']
): { date: string; serviceLabel: string }[] {
  const slots: { date: string; serviceLabel: string }[] = [];
  const dayMap = new Map<number, string[]>();

  for (const d of days) {
    dayMap.set(d.dayOfWeek, d.services);
  }

  const start = new Date(startDate + 'T12:00:00');
  const end = new Date(endDate + 'T12:00:00');

  for (
    const current = new Date(start);
    current <= end;
    current.setDate(current.getDate() + 1)
  ) {
    const dow = current.getDay();
    const services = dayMap.get(dow);
    if (services) {
      const iso = formatDateISO(current);
      for (const svc of services) {
        slots.push({ date: iso, serviceLabel: svc });
      }
    }
  }

  return slots;
}

function isUnavailable(
  memberId: number,
  date: string,
  serviceLabel: string,
  unavailabilities: Record<number, { date: string; serviceLabel: string | null }[]>
): boolean {
  const entries = unavailabilities[memberId];
  if (!entries) return false;

  return entries.some(
    (e) => e.date === date && (e.serviceLabel === null || e.serviceLabel === serviceLabel)
  );
}

function getActiveMembers(
  group: GroupInput,
  serviceLabel: string
): GroupMemberInput[] {
  return group.members.filter((m) => {
    if (!m.isFloating) return true;
    return m.serviceRestriction === null || m.serviceRestriction === serviceLabel;
  });
}

function shuffle<T>(arr: T[]): T[] {
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// --- Main Generation Function ---

export function generateSingingGroupSchedule(
  input: SingingGroupGenerationInput
): SingingGroupGenerationOutput {
  const { startDate, endDate, days, groups, unavailabilities, rules } = input;

  const warnings: string[] = [];
  const overrides: GeneratedOverride[] = [];

  // 1. Build and shuffle service slots
  const serviceSlots = shuffle(buildServiceSlots(startDate, endDate, days));

  if (groups.length === 0) {
    return { slots: [], overrides: [], warnings: ['No groups available for scheduling.'] };
  }

  // 2. Track per-group assignments
  const assignmentCount = new Map<number, number>();
  const serviceCounts = new Map<number, Map<string, number>>();
  const dateAssignments = new Map<number, Set<string>>(); // groupId -> set of dates

  for (const g of groups) {
    assignmentCount.set(g.id, 0);
    serviceCounts.set(g.id, new Map());
    dateAssignments.set(g.id, new Set());
  }

  const targetPerGroup = serviceSlots.length / groups.length;

  // 3. For each slot, score and pick group
  const resultSlots: GeneratedGroupSlot[] = [];

  for (const slot of serviceSlots) {
    let bestGroupId = groups[0].id;
    let bestScore = Infinity;

    for (const group of groups) {
      const count = assignmentCount.get(group.id) || 0;
      let score = count / targetPerGroup;

      // varyService penalty
      if (rules.varyService) {
        const svcMap = serviceCounts.get(group.id)!;
        const totalForGroup = count || 1;
        const svcCount = svcMap.get(slot.serviceLabel) || 0;
        const svcRatio = svcCount / totalForGroup;
        if (svcRatio > 0.6) {
          score += 0.5;
        }
      }

      // same-day penalty
      const dates = dateAssignments.get(group.id)!;
      if (dates.has(slot.date)) {
        score += 10;
      }

      if (score < bestScore) {
        bestScore = score;
        bestGroupId = group.id;
      }
    }

    // Update tracking
    assignmentCount.set(bestGroupId, (assignmentCount.get(bestGroupId) || 0) + 1);
    const svcMap = serviceCounts.get(bestGroupId)!;
    svcMap.set(slot.serviceLabel, (svcMap.get(slot.serviceLabel) || 0) + 1);
    dateAssignments.get(bestGroupId)!.add(slot.date);

    resultSlots.push({
      slotDate: slot.date,
      serviceLabel: slot.serviceLabel,
      groupId: bestGroupId,
      slotOrder: 0,
    });
  }

  // 4. Sort chronologically and assign slot orders
  resultSlots.sort((a, b) => {
    if (a.slotDate !== b.slotDate) return a.slotDate.localeCompare(b.slotDate);
    if (a.serviceLabel !== b.serviceLabel) return a.serviceLabel.localeCompare(b.serviceLabel);
    return 0;
  });

  let currentKey = '';
  let currentOrder = 0;
  for (const slot of resultSlots) {
    const key = `${slot.slotDate}|${slot.serviceLabel}`;
    if (key !== currentKey) {
      currentKey = key;
      currentOrder = 0;
    }
    slot.slotOrder = currentOrder++;
  }

  // 5. Check member unavailability and find replacements
  const groupMap = new Map<number, GroupInput>();
  for (const g of groups) {
    groupMap.set(g.id, g);
  }

  // Track which members are active in which slots on each date
  const memberDateSlots = new Map<number, Set<string>>(); // memberId -> set of dates

  for (const slot of resultSlots) {
    const group = groupMap.get(slot.groupId)!;
    const activeMembers = getActiveMembers(group, slot.serviceLabel);

    for (const member of activeMembers) {
      if (isUnavailable(member.memberId, slot.slotDate, slot.serviceLabel, unavailabilities)) {
        // Search other groups for replacement with same voiceType
        let replacementFound = false;

        for (const otherGroup of groups) {
          if (otherGroup.id === slot.groupId) continue;

          for (const candidate of otherGroup.members) {
            if (candidate.voiceType !== member.voiceType) continue;
            if (isUnavailable(candidate.memberId, slot.slotDate, slot.serviceLabel, unavailabilities)) continue;

            // Check if candidate is already active in another slot on same date
            const candidateDates = memberDateSlots.get(candidate.memberId);
            if (candidateDates && candidateDates.has(slot.slotDate)) continue;

            overrides.push({
              slotDate: slot.slotDate,
              serviceLabel: slot.serviceLabel,
              groupId: slot.groupId,
              originalMemberId: member.memberId,
              replacementMemberId: candidate.memberId,
              replacementName: candidate.memberName,
              reason: `${member.memberName} indisponibil/a`,
            });
            replacementFound = true;
            break;
          }
          if (replacementFound) break;
        }

        if (!replacementFound) {
          overrides.push({
            slotDate: slot.slotDate,
            serviceLabel: slot.serviceLabel,
            groupId: slot.groupId,
            originalMemberId: member.memberId,
            replacementMemberId: null,
            replacementName: null,
            reason: `${member.memberName} indisponibil/a`,
          });

          if (member.voiceType === 'lead') {
            warnings.push(
              `No lead replacement found for ${member.memberName} on ${slot.slotDate} (${slot.serviceLabel})`
            );
          }
        }
      } else {
        // Track member as active on this date
        if (!memberDateSlots.has(member.memberId)) {
          memberDateSlots.set(member.memberId, new Set());
        }
        memberDateSlots.get(member.memberId)!.add(slot.slotDate);
      }
    }
  }

  return { slots: resultSlots, overrides, warnings };
}
