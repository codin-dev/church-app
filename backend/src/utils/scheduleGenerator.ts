/**
 * Schedule Generation Algorithm
 *
 * A pure function that takes configuration and returns slot assignments
 * using a constraint-based round-robin approach.
 */

import { formatDateISO } from './dateUtils';

export interface UnavailabilityEntry {
  date: string;
  serviceLabel: string | null; // null = all services on that date
}

export interface GenerationInput {
  startDate: string; // ISO date YYYY-MM-DD
  endDate: string;
  days: { dayOfWeek: number; services: string[] }[]; // dayOfWeek: 0=Sunday, 1=Monday, etc.
  roleTypes: { id: number; name: string; countPerService: number }[];
  personPool: Record<number, number[]>; // roleTypeId → memberIds
  unavailabilities: Record<number, UnavailabilityEntry[]>; // memberId → entries
  rules: {
    noSameDay: boolean;        // P1: person not in both Dimineata AND Seara on same date
    varyService: boolean;       // P3: alternate service types for each person
    maxFrequencyPerMonth: number | null; // P5: hard cap per calendar month
  };
  weights?: Record<number, number>; // memberId → weight (0-200), default 100
}

export interface GeneratedSlot {
  slotDate: string;
  serviceLabel: string;
  roleTypeId: number;
  memberId: number | null;
  slotOrder: number;
}

/**
 * Builds a sorted list of all (date, service) pairs within the date range
 * that match the configured days of week.
 */
function buildServiceSlots(
  startDate: string,
  endDate: string,
  days: GenerationInput['days']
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

/**
 * Returns the calendar month key for a date string (YYYY-MM).
 */
function monthKey(date: string): string {
  return date.slice(0, 7);
}

/**
 * Generates a schedule by assigning members to slots using constraint-based
 * round-robin. The algorithm prioritises uniform distribution (least-assigned
 * first) and applies filtering rules in order, relaxing them when no valid
 * candidate can be found.
 */
export function generateSchedule(input: GenerationInput): GeneratedSlot[] {
  const { startDate, endDate, days, roleTypes, personPool, unavailabilities, rules, weights } = input;

  // Pre-compute unavailability for O(1) lookup
  const dateUnavailSets = new Map<number, Set<string>>();
  const serviceUnavailSets = new Map<number, Set<string>>();
  for (const [memberIdStr, entries] of Object.entries(unavailabilities)) {
    const memberId = Number(memberIdStr);
    const dates = new Set<string>();
    const services = new Set<string>();
    for (const entry of entries) {
      if (entry.serviceLabel === null) {
        dates.add(entry.date);
      } else {
        services.add(`${entry.date}|${entry.serviceLabel}`);
      }
    }
    dateUnavailSets.set(memberId, dates);
    serviceUnavailSets.set(memberId, services);
  }

  // Build the chronological list of (date, service) pairs
  const serviceSlots = buildServiceSlots(startDate, endDate, days);

  // Tracking structures — per ROLE TYPE for assignment counts
  const roleAssignmentCount = new Map<number, Map<number, number>>();
  const roleTargetRatio = new Map<number, Map<number, number>>();

  // Global tracking
  const monthlyCount = new Map<number, Map<string, number>>();
  // Members assigned to each date (any service): date -> Set<memberId>
  const dateAssigned = new Map<string, Set<number>>();
  // Set of memberIds assigned to each date+service: "date|service" -> Set<memberId>
  const dateServiceAssigned = new Map<string, Set<number>>();
  // Per-member service-type counts: memberId -> serviceLabel -> count
  const serviceTypeCount = new Map<number, Map<string, number>>();

  // Compute per-pool target ratios from weights
  for (const roleType of roleTypes) {
    const pool = personPool[roleType.id];
    if (!pool || pool.length === 0) continue;

    roleAssignmentCount.set(roleType.id, new Map());
    const ratioMap = new Map<number, number>();

    if (weights && Object.keys(weights).length > 0) {
      let totalWeight = 0;
      for (const id of pool) {
        totalWeight += weights[id] ?? 100;
      }
      const avgWeight = pool.length > 0 ? totalWeight / pool.length : 100;
      for (const id of pool) {
        const w = weights[id] ?? 100;
        ratioMap.set(id, avgWeight > 0 ? w / avgWeight : 1);
      }
    } else {
      for (const id of pool) {
        ratioMap.set(id, 1);
      }
    }

    roleTargetRatio.set(roleType.id, ratioMap);
  }

  const result: GeneratedSlot[] = [];

  // Shuffle slot order to avoid chronological bias (Bug 4)
  // We shuffle indices, not the array itself, to preserve date grouping for tracking
  const shuffledSlots = [...serviceSlots];
  for (let i = shuffledSlots.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffledSlots[i], shuffledSlots[j]] = [shuffledSlots[j], shuffledSlots[i]];
  }

  for (const slot of shuffledSlots) {
    const slotKey = `${slot.date}|${slot.serviceLabel}`;

    if (!dateServiceAssigned.has(slotKey)) {
      dateServiceAssigned.set(slotKey, new Set());
    }
    if (!dateAssigned.has(slot.date)) {
      dateAssigned.set(slot.date, new Set());
    }
    const assignedToThisService = dateServiceAssigned.get(slotKey)!;
    const assignedToThisDate = dateAssigned.get(slot.date)!;

    const month = monthKey(slot.date);

    for (const roleType of roleTypes) {
      const pool = personPool[roleType.id];
      if (!pool || pool.length === 0) continue;

      const countMap = roleAssignmentCount.get(roleType.id)!;
      const ratioMap = roleTargetRatio.get(roleType.id)!;

      const groupStartIdx = result.length;
      let assignedCount = 0;

      for (let order = 0; order < roleType.countPerService; order++) {
        const memberId = pickCandidate(
          pool, slot.date, slot.serviceLabel, month,
          assignedToThisService, assignedToThisDate,
          dateUnavailSets, serviceUnavailSets,
          countMap, monthlyCount, serviceTypeCount,
          rules, ratioMap
        );

        result.push({
          slotDate: slot.date,
          serviceLabel: slot.serviceLabel,
          roleTypeId: roleType.id,
          memberId,
          slotOrder: order,
        });
        assignedCount++;

        if (memberId === null) continue;

        // Update tracking
        countMap.set(memberId, (countMap.get(memberId) ?? 0) + 1);
        assignedToThisService.add(memberId);
        assignedToThisDate.add(memberId);

        // Update service type count
        if (!serviceTypeCount.has(memberId)) serviceTypeCount.set(memberId, new Map());
        const stc = serviceTypeCount.get(memberId)!;
        stc.set(slot.serviceLabel, (stc.get(slot.serviceLabel) ?? 0) + 1);

        if (!monthlyCount.has(memberId)) monthlyCount.set(memberId, new Map());
        const memberMonthly = monthlyCount.get(memberId)!;
        memberMonthly.set(month, (memberMonthly.get(month) ?? 0) + 1);
      }

      // Shuffle slot orders within this group (Fisher-Yates on slotOrder values)
      if (assignedCount > 1) {
        const orders: number[] = [];
        for (let i = groupStartIdx; i < result.length; i++) {
          orders.push(result[i].slotOrder);
        }
        for (let i = orders.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [orders[i], orders[j]] = [orders[j], orders[i]];
        }
        for (let i = groupStartIdx; i < result.length; i++) {
          result[i].slotOrder = orders[i - groupStartIdx];
        }
      }
    }
  }

  return result;
}

/**
 * Checks if a member is unavailable for a given date+service.
 */
function isUnavailable(
  memberId: number,
  date: string,
  serviceLabel: string,
  dateUnavailSets: Map<number, Set<string>>,
  serviceUnavailSets: Map<number, Set<string>>
): boolean {
  if (dateUnavailSets.get(memberId)?.has(date)) return true;
  if (serviceUnavailSets.get(memberId)?.has(`${date}|${serviceLabel}`)) return true;
  return false;
}

/**
 * Picks the best candidate from the pool using a penalty-based scoring system.
 * Lower score = better candidate (more underserved).
 * 
 * Base score: Total assignments / Target ratio.
 * Penalties are added for rule violations:
 * - varyService: Adds points proportional to how many times they've done THIS service.
 * - maxFrequencyPerMonth: Adds 10000 points (soft block, gracefully degrades if no one else is available).
 * - noSameDay: Adds 20000 points (stronger soft block).
 */
function pickCandidate(
  pool: number[],
  date: string,
  serviceLabel: string,
  month: string,
  assignedToThisService: Set<number>,
  assignedToThisDate: Set<number>,
  dateUnavailSets: Map<number, Set<string>>,
  serviceUnavailSets: Map<number, Set<string>>,
  assignmentCount: Map<number, number>,
  monthlyCount: Map<number, Map<string, number>>,
  serviceTypeCount: Map<number, Map<string, number>>,
  rules: GenerationInput['rules'],
  targetRatio: Map<number, number>
): number | null {
  let bestId: number | null = null;
  let bestScore = Infinity;

  // Small jitter to break ties fairly among candidates with identical scores
  const jitterMax = 0.01;

  for (const id of pool) {
    // P0: Unavailability (hard block)
    if (isUnavailable(id, date, serviceLabel, dateUnavailSets, serviceUnavailSets)) continue;

    // P0: Cannot be assigned twice to the exact same service slot (hard block)
    if (assignedToThisService.has(id)) continue;

    const count = assignmentCount.get(id) ?? 0;
    const ratio = targetRatio.get(id) ?? 1;

    // Base score represents how "underserved" they are overall
    let score = ratio > 0 ? (count / ratio) : count;
    score += Math.random() * jitterMax;

    // P3: varyService - penalize picking a service they have already done many times.
    // Uses raw svcCount (not divided by ratio) so high-weight members don't get
    // a smaller penalty, which would let them accumulate more assignments unfairly.
    if (rules.varyService) {
      const svcCount = serviceTypeCount.get(id)?.get(serviceLabel) ?? 0;
      score += svcCount;
    }

    // P5: maxFrequencyPerMonth - soft block if over limit
    if (rules.maxFrequencyPerMonth !== null) {
      const mc = monthlyCount.get(id)?.get(month) ?? 0;
      if (mc >= rules.maxFrequencyPerMonth) {
        score += 10000;
      }
    }

    // P1: noSameDay - strong soft block if already scheduled today
    if (rules.noSameDay) {
      if (assignedToThisDate.has(id)) {
        score += 20000;
      }
    }

    if (score < bestScore) {
      bestScore = score;
      bestId = id;
    }
  }

  return bestId;
}
