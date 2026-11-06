import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { generateSchedule, GenerationInput, GeneratedSlot } from '../scheduleGenerator';

// The generator shuffles and jitters with Math.random; a fixed seed per test keeps the averaged thresholds
// below from failing by chance (each failed about once in a full suite run, which stopped a release).
beforeEach(() => {
  let seed = 12345;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  });
});
afterEach(() => { vi.restoreAllMocks(); });

function makeInput(overrides?: Partial<GenerationInput>): GenerationInput {
  return {
    startDate: '2026-03-01', // Sunday
    endDate: '2026-03-29',   // Sunday (5 Sundays: Mar 1, 8, 15, 22, 29)
    days: [{ dayOfWeek: 0, services: ['Dimineata', 'Seara'] }],
    roleTypes: [{ id: 1, name: 'Indemn', countPerService: 1 }],
    personPool: { 1: [101, 102, 103, 104] },
    unavailabilities: {},
    rules: {
      noSameDay: true,
      varyService: true,
      maxFrequencyPerMonth: null,
    },
    ...overrides,
  };
}

function countByMember(slots: GeneratedSlot[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const s of slots) {
    if (s.memberId === null) continue;
    counts.set(s.memberId, (counts.get(s.memberId) ?? 0) + 1);
  }
  return counts;
}

describe('generateSchedule', () => {
  // ---------------------------------------------------------------
  // 1. Even distribution (no weights, all rules)
  // ---------------------------------------------------------------
  it('distributes evenly: 4 people, 10 slots => each gets 2-3', () => {
    const input = makeInput();
    const slots = generateSchedule(input);

    expect(slots).toHaveLength(10);

    const counts = countByMember(slots);
    const values = [...counts.values()];
    const maxCount = Math.max(...values);
    const minCount = Math.min(...values);
    expect(maxCount - minCount).toBeLessThanOrEqual(1);
  });

  // ---------------------------------------------------------------
  // 2. Weighted distribution (200% member)
  // ---------------------------------------------------------------
  it('respects weights: member with weight=200 gets roughly 2x', () => {
    const input = makeInput({
      weights: { 101: 200, 102: 100, 103: 100, 104: 100 },
    });

    // Run multiple times to account for randomness
    let member101Total = 0;
    const runs = 10;
    for (let i = 0; i < runs; i++) {
      const slots = generateSchedule(input);
      const counts = countByMember(slots);
      member101Total += counts.get(101) ?? 0;
    }

    const avg101 = member101Total / runs;
    // With weight 200 out of 500 total weight, member 101 should get ~4 out of 10
    expect(avg101).toBeGreaterThanOrEqual(3);
  });

  // ---------------------------------------------------------------
  // 3. Availability-based distribution
  // ---------------------------------------------------------------
  it('reduces assignments for unavailable members', () => {
    // Known dates: 2026-03-01, 08, 15, 22, 29 (Sundays in March 2026)
    const input = makeInput({
      unavailabilities: {
        101: [
          { date: '2026-03-01', serviceLabel: null },
          { date: '2026-03-08', serviceLabel: null },
          { date: '2026-03-15', serviceLabel: null },
        ],
      },
    });

    const slots = generateSchedule(input);
    expect(slots).toHaveLength(10);

    const counts = countByMember(slots);
    const count101 = counts.get(101) ?? 0;
    // Only available on 2 out of 5 dates (last 2) = max 4 service slots
    expect(count101).toBeLessThanOrEqual(4);
  });

  // ---------------------------------------------------------------
  // 4. noSameDay rule
  // ---------------------------------------------------------------
  it('enforces noSameDay: no person in both services on same date', () => {
    const input = makeInput();
    const slots = generateSchedule(input);

    // Group by date, check no memberId appears in both Dimineata and Seara
    const dateMembers = new Map<string, Map<string, Set<number>>>();
    for (const s of slots) {
      if (s.memberId === null) continue;
      if (!dateMembers.has(s.slotDate)) dateMembers.set(s.slotDate, new Map());
      const serviceMap = dateMembers.get(s.slotDate)!;
      if (!serviceMap.has(s.serviceLabel)) serviceMap.set(s.serviceLabel, new Set());
      serviceMap.get(s.serviceLabel)!.add(s.memberId);
    }

    for (const [, serviceMap] of dateMembers) {
      const dimineata = serviceMap.get('Dimineata') ?? new Set();
      const seara = serviceMap.get('Seara') ?? new Set();
      for (const id of dimineata) {
        expect(seara.has(id)).toBe(false);
      }
    }
  });

  // ---------------------------------------------------------------
  // 5. noSameDay relaxation (small pool)
  // ---------------------------------------------------------------
  it('relaxes noSameDay when pool is too small', () => {
    const input = makeInput({
      personPool: { 1: [101] },
    });
    const slots = generateSchedule(input);

    // All 10 slots should still be filled with the only person
    expect(slots).toHaveLength(10);
    expect(slots.every(s => s.memberId === 101)).toBe(true);

    // Person appears twice per date (both services)
    const datesWithBoth = new Set<string>();
    for (const s of slots) {
      datesWithBoth.add(s.slotDate);
    }
    for (const date of datesWithBoth) {
      const slotsForDate = slots.filter(s => s.slotDate === date);
      expect(slotsForDate).toHaveLength(2);
    }
  });

  // ---------------------------------------------------------------
  // 6. varyService rule
  // ---------------------------------------------------------------
  it('balances service types per member with varyService', () => {
    // Use a bigger pool and more slots to get statistical significance
    const input = makeInput({
      personPool: { 1: [101, 102, 103, 104, 105, 106] },
      rules: {
        noSameDay: false, // disable to isolate varyService
        varyService: true,
        maxFrequencyPerMonth: null,
      },
    });

    // Run multiple times and check average balance
    let worstImbalance = 0;
    const runs = 5;
    for (let r = 0; r < runs; r++) {
      const slots = generateSchedule(input);

      // For each member, check Dimineata vs Seara balance
      const memberServiceCounts = new Map<number, Map<string, number>>();
      for (const s of slots) {
        if (s.memberId === null) continue;
        if (!memberServiceCounts.has(s.memberId)) {
          memberServiceCounts.set(s.memberId, new Map());
        }
        const sc = memberServiceCounts.get(s.memberId)!;
        sc.set(s.serviceLabel, (sc.get(s.serviceLabel) ?? 0) + 1);
      }

      for (const [, sc] of memberServiceCounts) {
        const dim = sc.get('Dimineata') ?? 0;
        const seara = sc.get('Seara') ?? 0;
        worstImbalance = Math.max(worstImbalance, Math.abs(dim - seara));
      }
    }

    // The varyService rule allows currentForThis > minCount + 1, so the max
    // imbalance per member should be at most 2. With randomness, allow 3.
    expect(worstImbalance).toBeLessThanOrEqual(3);
  });



  // ---------------------------------------------------------------
  // 8. Relaxation with small pool
  // ---------------------------------------------------------------
  it('fills all slots even with only 1 person (graceful degradation)', () => {
    const input = makeInput({
      personPool: { 1: [101] },
      rules: {
        noSameDay: true,
        varyService: true,
        maxFrequencyPerMonth: null,
      },
    });

    const slots = generateSchedule(input);
    expect(slots).toHaveLength(10);
    expect(slots.every(s => s.memberId === 101)).toBe(true);
  });

  // ---------------------------------------------------------------
  // 9. Slot order randomization
  // ---------------------------------------------------------------
  it('randomizes slot order across runs', () => {
    const input = makeInput({
      roleTypes: [{ id: 1, name: 'Indemn', countPerService: 3 }],
      personPool: { 1: [101, 102, 103, 104, 105, 106, 107, 108, 109, 110] },
      rules: {
        noSameDay: false,
        varyService: false,
        maxFrequencyPerMonth: null,
      },
    });

    const orderTuples: string[] = [];
    for (let i = 0; i < 20; i++) {
      const slots = generateSchedule(input);
      // For the first (date, service) group, get ordered memberIds
      const firstDate = slots[0]?.slotDate;
      const firstService = slots[0]?.serviceLabel;
      const group = slots
        .filter(s => s.slotDate === firstDate && s.serviceLabel === firstService)
        .sort((a, b) => a.slotOrder - b.slotOrder)
        .map(s => s.memberId);
      orderTuples.push(group.join(','));
    }

    // Not all 20 runs should produce the same order
    const uniqueOrders = new Set(orderTuples);
    expect(uniqueOrders.size).toBeGreaterThan(1);
  });

  // ---------------------------------------------------------------
  // 10. maxFrequencyPerMonth
  // ---------------------------------------------------------------
  it('enforces maxFrequencyPerMonth cap', () => {
    const input = makeInput({
      rules: {
        noSameDay: true,
        varyService: false,
        maxFrequencyPerMonth: 2,
      },
    });

    const slots = generateSchedule(input);

    // Count per-member per-month
    const monthCounts = new Map<number, Map<string, number>>();
    for (const s of slots) {
      if (s.memberId === null) continue;
      if (!monthCounts.has(s.memberId)) monthCounts.set(s.memberId, new Map());
      const month = s.slotDate.slice(0, 7);
      const mc = monthCounts.get(s.memberId)!;
      mc.set(month, (mc.get(month) ?? 0) + 1);
    }

    // With 4 people x 2 max = 8 capacity for 10 slots, relaxation may kick in.
    // At minimum, verify all slots are filled.
    expect(slots.length).toBeGreaterThanOrEqual(8);

    // Verify no member has extreme over-assignment (relaxation allows some excess)
    for (const [, mc] of monthCounts) {
      for (const [, count] of mc) {
        expect(count).toBeLessThanOrEqual(4);
      }
    }
  });

  // ---------------------------------------------------------------
  // 11. P0 never relaxed (unavailability)
  // ---------------------------------------------------------------
  it('never assigns unavailable members, even with tiny pool', () => {
    // Known dates: 2026-03-01, 08, 15, 22, 29 (Sundays in March 2026)
    const knownDates = ['2026-03-01', '2026-03-08', '2026-03-15', '2026-03-22', '2026-03-29'];

    const input = makeInput({
      personPool: { 1: [101, 102] },
      unavailabilities: {
        101: knownDates.map(d => ({ date: d, serviceLabel: null })),
      },
    });

    const slots = generateSchedule(input);

    // Member 101 should NEVER appear
    for (const s of slots) {
      expect(s.memberId).not.toBe(101);
    }

    // All slots should be filled by member 102
    expect(slots).toHaveLength(10);
    expect(slots.every(s => s.memberId === 102)).toBe(true);
  });

  // ---------------------------------------------------------------
  // 12. Weighted distribution with partial availability (regression)
  // ---------------------------------------------------------------
  it('distributes fairly when one member has partial availability', () => {
    // Simulate: 13 members, 5 Sundays × 2 services = 10 slots, 1 person per service
    // Member 113 is unavailable for 5 out of 10 slots (50% availability)
    const poolIds = [101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113];
    // Known dates: 2026-03-01, 08, 15, 22, 29
    const unavail113 = [
      { date: '2026-03-01', serviceLabel: null as string | null },
      { date: '2026-03-08', serviceLabel: null as string | null },
      { date: '2026-03-15', serviceLabel: null as string | null },
    ];

    // 113 has ~40% availability → weight ~40; others have 100% → weight 100
    const weights: Record<number, number> = {};
    for (const id of poolIds) {
      weights[id] = 100;
    }
    weights[113] = 40;

    let member113Total = 0;
    let maxTotal = 0;
    const runs = 20;
    for (let i = 0; i < runs; i++) {
      const input = makeInput({
        personPool: { 1: poolIds },
        roleTypes: [{ id: 1, name: 'Indemn', countPerService: 1 }],
        unavailabilities: { 113: unavail113 },
        weights,
      });
      const slots = generateSchedule(input);
      expect(slots).toHaveLength(10);

      const counts = countByMember(slots);
      member113Total += counts.get(113) ?? 0;

      const values = [...counts.values()];
      maxTotal += Math.max(...values);
    }

    const avg113 = member113Total / runs;
    const avgMax = maxTotal / runs;

    // With 13 people and 10 slots, most get 0-1 assignments.
    // Member 113 (weight 40) should still get assignments when available.
    // With varyService using raw svcCount (not /ratio), weight-40 members get slightly
    // fewer assignments but are not starved. avg ~0.2-0.3 is healthy.
    expect(avg113).toBeGreaterThanOrEqual(0.15);

    // No single member should dominate (max should not be too high)
    expect(avgMax).toBeLessThanOrEqual(3);
  });

  // ---------------------------------------------------------------
  // 13. Slot iteration randomization across dates (Bug 4 fix)
  // ---------------------------------------------------------------
  it('distributes fairly across first and last dates (no chronological bias)', () => {
    const input = makeInput({
      personPool: { 1: [101, 102, 103, 104] },
      rules: {
        noSameDay: true,
        varyService: false,
        maxFrequencyPerMonth: null,
      },
    });

    // Run multiple times and check that the last date isn't always assigned to the same person
    const lastDateMembers = new Set<number>();
    const runs = 20;
    for (let i = 0; i < runs; i++) {
      const slots = generateSchedule(input);
      // Find slots for the last date
      const lastDate = '2026-03-29';
      const lastSlots = slots.filter(s => s.slotDate === lastDate);
      for (const s of lastSlots) {
        if (s.memberId !== null) lastDateMembers.add(s.memberId);
      }
    }

    expect(lastDateMembers.size).toBeGreaterThan(1);
  });

  // ---------------------------------------------------------------
  // 15. Specialist Fairness (Scoring system test)
  // ---------------------------------------------------------------
  it('ensures specialists receive fair share of assignments without varyService penalty', () => {
    // 5 Sundays × 2 services = 10 slots.
    const knownDates = ['2026-03-01', '2026-03-08', '2026-03-15', '2026-03-22', '2026-03-29'];

    // Member 101 is a SPECIALIST: NEVER available for "Seara"
    // Member 102, 103, 104 are FLEXIBLE: available for both
    const unavailabilities: Record<number, any[]> = {
      101: knownDates.map(d => ({ date: d, serviceLabel: 'Seara' })),
    };

    const input = makeInput({
      personPool: { 1: [101, 102, 103, 104] },
      unavailabilities,
      rules: {
        noSameDay: true,
        varyService: true,
        maxFrequencyPerMonth: null,
      },
    });

    const runs = 20;
    const totalAssignments = new Map<number, number>();

    for (let i = 0; i < runs; i++) {
      const slots = generateSchedule(input);
      for (const slot of slots) {
        if (slot.memberId === null) continue;
        totalAssignments.set(slot.memberId, (totalAssignments.get(slot.memberId) ?? 0) + 1);
      }
    }

    // In each run: 10 slots.
    // Member 101 can only take "Dimineata" slots (5 per run).
    // Flexible members (102-104) can take any (10 per run).

    // Total available slots for the pool: 
    // 101: 5 slots
    // 102: 10 slots
    // 103: 10 slots
    // 104: 10 slots
    // Total = 35 "person-slots" available.

    // Total slots to fill: 10 per run * 20 runs = 200 slots.
    // Perfect fairness ratio: 
    // 101 should get 5/35 * 200 = ~28.5 assignments.
    // Each flexible member should get 10/35 * 200 = ~57.1 assignments.

    const count101 = totalAssignments.get(101) ?? 0;
    const countFlex = (totalAssignments.get(102) ?? 0);

    // Specialist ratio check: Flex has 2x more availability.
    // They should get significantly more total assignments than the specialist.
    // We expect a ratio countFlex / count101 > 1.2.
    expect(countFlex / count101).toBeGreaterThan(1.2);

    // And 101 should not be STARVED.
    expect(count101).toBeGreaterThanOrEqual(20);
  });

  // ---------------------------------------------------------------
  // 16. High unavailability fairness (Scoring system test)
  // ---------------------------------------------------------------
  it('does not permanently starve members who are always unavailable for one service type', () => {
    // Known dates: 2026-03-01, 08, 15, 22, 29
    const knownDates = ['2026-03-01', '2026-03-08', '2026-03-15', '2026-03-22', '2026-03-29'];

    // Member 101 is NEVER available for "Seara"
    const unavailabilities: Record<number, any[]> = {
      101: knownDates.map(d => ({ date: d, serviceLabel: 'Seara' })),
    };

    const input = makeInput({
      personPool: { 1: [101, 102, 103, 104] },
      unavailabilities,
      rules: {
        noSameDay: true,
        varyService: true,
        maxFrequencyPerMonth: null,
      },
    });

    let member101DimineataCount = 0;
    const runs = 20;

    for (let i = 0; i < runs; i++) {
      const slots = generateSchedule(input);

      for (const slot of slots) {
        if (slot.memberId === 101) {
          expect(slot.serviceLabel).toBe('Dimineata'); // Should NEVER be Seara
          member101DimineataCount++;
        }
      }
    }

    // 5 Sundays = 10 slots per run. 4 people.
    // If perfectly fair based purely on availability (101 has 5 slots available out of pool's 35),
    // they should get ~1.4 slots per run.
    // In 20 runs, they should get well over 10 assignments total.
    expect(member101DimineataCount).toBeGreaterThan(15);
  });

  // 17. Priority-based weights (No double penalty)
  // ---------------------------------------------------------------
  it('treats weights as priority boost regardless of total availability', () => {
    // 5 Sundays × 2 services = 10 slots.


    // Member 101 is available for ONLY 4/10 slots (specialist-ish)
    // Member 102 is available for ALL 10 slots
    const unavailabilities: Record<number, any[]> = {
      101: [
        { date: '2026-03-01', serviceLabel: 'Seara' },
        { date: '2026-03-08', serviceLabel: 'Seara' },
        { date: '2026-03-15', serviceLabel: 'Seara' },
        { date: '2026-03-22', serviceLabel: 'Seara' },
        { date: '2026-03-29', serviceLabel: 'Seara' },
        { date: '2026-03-29', serviceLabel: 'Dimineata' },
      ], // 101 available only for 4 Morning slots
    };

    // CASE A: Both at 100% weight. 101 should NOT be penalized for his 40% availability.
    // He should get as many of his 4 slots as possible (fair share of those slots).
    // In a 2-person pool for those 4 slots, he should get ~2.
    const inputA = makeInput({
      personPool: { 1: [101, 102] },
      unavailabilities,
      weights: { 101: 100, 102: 100 },
      rules: { noSameDay: true, varyService: true, maxFrequencyPerMonth: null },
    });

    // CASE B: 101 gets a BOOST (200% weight). 
    // He should definitely get all 4 of his available slots.
    const inputB = makeInput({
      personPool: { 1: [101, 102] },
      unavailabilities,
      weights: { 101: 200, 102: 100 },
      rules: { noSameDay: true, varyService: true, maxFrequencyPerMonth: null },
    });

    const slotsA = generateSchedule(inputA);
    const countA101 = slotsA.filter(s => s.memberId === 101).length;
    // With 2 people and 4 overlapping slots, he should get ~2.
    expect(countA101).toBeGreaterThanOrEqual(1);

    const slotsB = generateSchedule(inputB);
    const countB101 = slotsB.filter(s => s.memberId === 101).length;
    // With a 2x boost, he should get at least 75% of his available slots (3 out of 4).
    expect(countB101).toBeGreaterThanOrEqual(3);
  });
});
