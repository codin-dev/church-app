import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { generateSchedule, GenerationInput, GeneratedSlot } from '../scheduleGenerator';

// The generator shuffles and jitters with Math.random; a fixed seed per test keeps the threshold checks from failing by chance
beforeEach(() => {
  let seed = 12345;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  });
});
afterEach(() => { vi.restoreAllMocks(); });

// ============================================================
// HELPERS
// ============================================================

/** Get all Sundays (YYYY-MM-DD) in a given month/year */
function getSundaysInMonth(year: number, month: number): string[] {
  const sundays: string[] = [];
  const daysInMonth = new Date(year, month, 0).getDate();
  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, month - 1, day, 12, 0, 0);
    if (date.getDay() === 0) {
      const yyyy = date.getFullYear();
      const mm = String(date.getMonth() + 1).padStart(2, '0');
      const dd = String(date.getDate()).padStart(2, '0');
      sundays.push(`${yyyy}-${mm}-${dd}`);
    }
  }
  return sundays;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function countByMember(slots: GeneratedSlot[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const s of slots) {
    if (s.memberId !== null) {
      counts.set(s.memberId, (counts.get(s.memberId) ?? 0) + 1);
    }
  }
  return counts;
}

function countByMemberAndService(slots: GeneratedSlot[]): Map<number, Map<string, number>> {
  const result = new Map<number, Map<string, number>>();
  for (const s of slots) {
    if (s.memberId === null) continue;
    if (!result.has(s.memberId)) result.set(s.memberId, new Map());
    const svc = result.get(s.memberId)!;
    svc.set(s.serviceLabel, (svc.get(s.serviceLabel) ?? 0) + 1);
  }
  return result;
}

// ============================================================
// FIXTURES
// ============================================================

const YEAR = 2026;
const INDEMN_POOL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const PREDICA_POOL = [11, 12, 13];
const MEMBER_7_ID = 7;

function buildMember7Unavailability(year: number, month: number) {
  return getSundaysInMonth(year, month).map(date => ({
    date,
    serviceLabel: 'Seara' as string | null,
  }));
}

// ============================================================
// RULE CONFIGS
// ============================================================

interface RuleConfig {
  name: string;
  rules: GenerationInput['rules'];
}

const RULE_CONFIGS: RuleConfig[] = [
  {
    name: 'A: all rules (noSameDay + varyService)',
    rules: { noSameDay: true, varyService: true, maxFrequencyPerMonth: null },
  },
  {
    name: 'B: noSameDay only',
    rules: { noSameDay: true, varyService: false, maxFrequencyPerMonth: null },
  },
  {
    name: 'C: varyService only',
    rules: { noSameDay: false, varyService: true, maxFrequencyPerMonth: null },
  },
  {
    name: 'D: all rules + maxFreq=3',
    rules: { noSameDay: true, varyService: true, maxFrequencyPerMonth: 3 },
  },
  {
    name: 'E: no soft rules',
    rules: { noSameDay: false, varyService: false, maxFrequencyPerMonth: null },
  },
];

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const RUNS_PER_TEST = 5;

// ============================================================
// INPUT BUILDER
// ============================================================

function buildInput(month: number, ruleConfig: RuleConfig): GenerationInput {
  const startDate = `${YEAR}-${pad2(month)}-01`;
  const lastDay = new Date(YEAR, month, 0).getDate();
  const endDate = `${YEAR}-${pad2(month)}-${pad2(lastDay)}`;

  return {
    startDate,
    endDate,
    days: [{ dayOfWeek: 0, services: ['Dimineata', 'Seara'] }],
    roleTypes: [
      { id: 1, name: 'Indemn', countPerService: 3 },
      { id: 2, name: 'Predica', countPerService: 1 },
    ],
    personPool: {
      1: [...INDEMN_POOL],
      2: [...PREDICA_POOL],
    },
    unavailabilities: {
      [MEMBER_7_ID]: buildMember7Unavailability(YEAR, month),
    },
    rules: ruleConfig.rules,
  };
}

// ============================================================
// TESTS
// ============================================================

describe('Schedule Generator — Realistic Suite', () => {

  // ----------------------------------------------------------
  // 1. Slot count correctness
  // ----------------------------------------------------------
  for (const config of RULE_CONFIGS) {
    describe(`[Slot Count] ${config.name}`, () => {
      for (const month of MONTHS) {
        it(`${MONTH_NAMES[month - 1]}: correct slot count`, () => {
          const input = buildInput(month, config);
          const sundays = getSundaysInMonth(YEAR, month);
          const expected = sundays.length * 2 * (3 + 1);

          for (let run = 0; run < RUNS_PER_TEST; run++) {
            const slots = generateSchedule(input);
            expect(slots).toHaveLength(expected);
          }
        });
      }
    });
  }

  // ----------------------------------------------------------
  // 2. Member 7 NEVER assigned to Seara
  // ----------------------------------------------------------
  for (const config of RULE_CONFIGS) {
    describe(`[Member7 Hard] ${config.name}`, () => {
      for (const month of MONTHS) {
        it(`${MONTH_NAMES[month - 1]}: member 7 never Seara`, () => {
          const input = buildInput(month, config);

          for (let run = 0; run < RUNS_PER_TEST; run++) {
            const slots = generateSchedule(input);
            const violations = slots.filter(
              s => s.memberId === MEMBER_7_ID && s.serviceLabel === 'Seara'
            );
            expect(violations).toHaveLength(0);
          }
        });
      }
    });
  }

  // ----------------------------------------------------------
  // 3. Pool separation
  // ----------------------------------------------------------
  for (const config of RULE_CONFIGS) {
    describe(`[Pool Sep] ${config.name}`, () => {
      for (const month of MONTHS) {
        it(`${MONTH_NAMES[month - 1]}: no cross-pool assignment`, () => {
          const input = buildInput(month, config);

          for (let run = 0; run < RUNS_PER_TEST; run++) {
            const slots = generateSchedule(input);
            for (const slot of slots) {
              if (slot.memberId === null) continue;
              if (slot.roleTypeId === 1) {
                expect(INDEMN_POOL).toContain(slot.memberId);
              } else {
                expect(PREDICA_POOL).toContain(slot.memberId);
              }
            }
          }
        });
      }
    });
  }

  // ----------------------------------------------------------
  // 4. Indemn distribution fairness
  // ----------------------------------------------------------
  for (const config of RULE_CONFIGS) {
    describe(`[Indemn Dist] ${config.name}`, () => {
      for (const month of MONTHS) {
        it(`${MONTH_NAMES[month - 1]}: Indemn spread ≤ 3`, () => {
          const input = buildInput(month, config);

          for (let run = 0; run < RUNS_PER_TEST; run++) {
            const slots = generateSchedule(input);
            const indemnSlots = slots.filter(s => s.roleTypeId === 1);
            const counts = countByMember(indemnSlots);
            const allCounts = INDEMN_POOL.map(id => counts.get(id) ?? 0);
            const spread = Math.max(...allCounts) - Math.min(...allCounts);
            expect(spread).toBeLessThanOrEqual(3);
          }
        });
      }
    });
  }

  // ----------------------------------------------------------
  // 5. Predica distribution fairness
  // ----------------------------------------------------------
  for (const config of RULE_CONFIGS) {
    describe(`[Predica Dist] ${config.name}`, () => {
      for (const month of MONTHS) {
        it(`${MONTH_NAMES[month - 1]}: Predica spread ≤ 3`, () => {
          const input = buildInput(month, config);

          for (let run = 0; run < RUNS_PER_TEST; run++) {
            const slots = generateSchedule(input);
            const predicaSlots = slots.filter(s => s.roleTypeId === 2);
            const counts = countByMember(predicaSlots);
            const allCounts = PREDICA_POOL.map(id => counts.get(id) ?? 0);
            const spread = Math.max(...allCounts) - Math.min(...allCounts);
            // 3 people, 8-10 slots: e.g. 4-3-3 (spread=1) or 4-4-2 (spread=2)
            // Randomized slot processing can occasionally produce 5-3-2 (spread=3)
            expect(spread).toBeLessThanOrEqual(3);
          }
        });
      }
    });
  }

  // ----------------------------------------------------------
  // 6. noSameDay compliance (configs A, B, D)
  // ----------------------------------------------------------
  for (const config of RULE_CONFIGS.filter(c => c.rules.noSameDay)) {
    describe(`[noSameDay] ${config.name}`, () => {
      for (const month of MONTHS) {
        it(`${MONTH_NAMES[month - 1]}: no member in both services same day`, () => {
          const input = buildInput(month, config);

          for (let run = 0; run < RUNS_PER_TEST; run++) {
            const slots = generateSchedule(input);
            const byDate = new Map<string, Map<string, Set<number>>>();
            for (const s of slots) {
              if (s.memberId === null) continue;
              if (!byDate.has(s.slotDate)) byDate.set(s.slotDate, new Map());
              const svcMap = byDate.get(s.slotDate)!;
              if (!svcMap.has(s.serviceLabel)) svcMap.set(s.serviceLabel, new Set());
              svcMap.get(s.serviceLabel)!.add(s.memberId);
            }

            for (const [, svcMap] of byDate) {
              const dim = svcMap.get('Dimineata') ?? new Set();
              const seara = svcMap.get('Seara') ?? new Set();
              for (const id of dim) {
                expect(seara.has(id)).toBe(false);
              }
            }
          }
        });
      }
    });
  }

  // ----------------------------------------------------------
  // 7. varyService compliance (configs A, C, D)
  // ----------------------------------------------------------
  for (const config of RULE_CONFIGS.filter(c => c.rules.varyService)) {
    describe(`[varyService] ${config.name}`, () => {
      for (const month of MONTHS) {
        it(`${MONTH_NAMES[month - 1]}: per-member service balance ≤ 3`, () => {
          const input = buildInput(month, config);

          for (let run = 0; run < RUNS_PER_TEST; run++) {
            const slots = generateSchedule(input);
            const bySvc = countByMemberAndService(slots);

            for (const [memberId, svcCounts] of bySvc) {
              // Member 7 only available Dimineata — skip
              if (memberId === MEMBER_7_ID) continue;

              const dim = svcCounts.get('Dimineata') ?? 0;
              const seara = svcCounts.get('Seara') ?? 0;
              expect(Math.abs(dim - seara)).toBeLessThanOrEqual(3);
            }
          }
        });
      }
    });
  }

  // ----------------------------------------------------------
  // 8. maxFrequencyPerMonth compliance (config D)
  // ----------------------------------------------------------
  for (const config of RULE_CONFIGS.filter(c => c.rules.maxFrequencyPerMonth !== null)) {
    describe(`[maxFreq] ${config.name}`, () => {
      for (const month of MONTHS) {
        it(`${MONTH_NAMES[month - 1]}: no member exceeds cap + 1`, () => {
          const input = buildInput(month, config);
          const cap = config.rules.maxFrequencyPerMonth!;

          for (let run = 0; run < RUNS_PER_TEST; run++) {
            const slots = generateSchedule(input);
            const counts = countByMember(slots);

            for (const [, count] of counts) {
              expect(count).toBeLessThanOrEqual(cap + 1);
            }
          }
        });
      }
    });
  }

  // ----------------------------------------------------------
  // 9. Cross-month consistency
  // ----------------------------------------------------------
  for (const config of RULE_CONFIGS) {
    it(`[Cross-month] ${config.name}: Indemn spread consistent across months`, () => {
      const monthSpreads: number[] = [];

      for (const month of MONTHS) {
        const input = buildInput(month, config);
        let worstSpread = 0;

        for (let run = 0; run < RUNS_PER_TEST; run++) {
          const slots = generateSchedule(input);
          const indemnSlots = slots.filter(s => s.roleTypeId === 1);
          const counts = countByMember(indemnSlots);
          const allCounts = INDEMN_POOL.map(id => counts.get(id) ?? 0);
          const spread = Math.max(...allCounts) - Math.min(...allCounts);
          worstSpread = Math.max(worstSpread, spread);
        }

        monthSpreads.push(worstSpread);
      }

      const avgSpread = monthSpreads.reduce((a, b) => a + b, 0) / monthSpreads.length;
      const maxSpread = Math.max(...monthSpreads);
      expect(maxSpread).toBeLessThanOrEqual(Math.max(avgSpread * 2, 3));
    });
  }

  // ----------------------------------------------------------
  // 10. Member 7 gets fair Dimineata despite Seara restriction
  // ----------------------------------------------------------
  it('Member 7 receives Dimineata assignments in every month (Config A)', () => {
    const config = RULE_CONFIGS[0];

    for (const month of MONTHS) {
      const input = buildInput(month, config);
      let m7Total = 0;

      for (let run = 0; run < RUNS_PER_TEST; run++) {
        const slots = generateSchedule(input);
        const m7Slots = slots.filter(
          s => s.memberId === MEMBER_7_ID && s.serviceLabel === 'Dimineata'
        );
        m7Total += m7Slots.length;
      }

      // Over 5 runs, member 7 should get at least 1 Dimineata assignment
      expect(m7Total).toBeGreaterThan(0);
    }
  });

  it('Member 7 Dimineata rate is comparable to others (Config A)', () => {
    const config = RULE_CONFIGS[0];
    let m7TotalDim = 0;
    let othersTotalDim = 0;
    const totalRuns = MONTHS.length * RUNS_PER_TEST;

    for (const month of MONTHS) {
      const input = buildInput(month, config);

      for (let run = 0; run < RUNS_PER_TEST; run++) {
        const slots = generateSchedule(input);
        const indemnDim = slots.filter(
          s => s.roleTypeId === 1 && s.serviceLabel === 'Dimineata'
        );
        const counts = countByMember(indemnDim);
        m7TotalDim += counts.get(MEMBER_7_ID) ?? 0;
        for (const id of INDEMN_POOL) {
          if (id !== MEMBER_7_ID) {
            othersTotalDim += counts.get(id) ?? 0;
          }
        }
      }
    }

    const avgM7 = m7TotalDim / totalRuns;
    const avgOthers = othersTotalDim / (totalRuns * (INDEMN_POOL.length - 1));

    // Member 7 should get at least 30% of others' Dimineata rate
    expect(avgM7).toBeGreaterThan(avgOthers * 0.3);
  });
});
