'use client';

import { useMemo } from 'react';
import { formatDateISO } from '@/lib/dateUtils';
import { DayConfig } from './StepPeriod';
import { RoleTypeConfig } from './StepRoleTypes';
import { PersonPool } from './StepPersonSelection';

interface StepDistributionProps {
  roleTypes: RoleTypeConfig[];
  personPool: PersonPool;
  memberNames: Record<number, string>; // memberId → full name
  unavailabilities: Record<number, Set<string>>;
  startDate: string;
  endDate: string;
  days: DayConfig[];
  weights: Record<string, number>; // memberId → weight (0-200)
  setWeights: (weights: Record<string, number>) => void;
}

/** Count total service slots in the date range */
export function countTotalSlots(startDate: string, endDate: string, days: DayConfig[]): number {
  const dayMap = new Map<number, number>();
  for (const d of days) {
    dayMap.set(d.dayOfWeek, d.services.filter((s) => s.trim()).length);
  }
  let count = 0;
  const start = new Date(startDate + 'T12:00:00');
  const end = new Date(endDate + 'T12:00:00');
  for (const current = new Date(start); current <= end; current.setDate(current.getDate() + 1)) {
    count += dayMap.get(current.getDay()) || 0;
  }
  return count;
}

/** Count how many slots a member is available for */
export function countAvailableSlots(
  memberId: number,
  startDate: string,
  endDate: string,
  days: DayConfig[],
  unavailabilities: Record<number, Set<string>>
): number {
  const memberUnavail = unavailabilities[memberId];
  let available = 0;
  const start = new Date(startDate + 'T12:00:00');
  const end = new Date(endDate + 'T12:00:00');

  for (const current = new Date(start); current <= end; current.setDate(current.getDate() + 1)) {
    const dayConf = days.find((d) => d.dayOfWeek === current.getDay());
    if (!dayConf) continue;
    const dateStr = formatDateISO(current);

    for (const svc of dayConf.services) {
      if (!svc.trim()) continue;
      if (!memberUnavail) {
        available++;
        continue;
      }
      // Check whole-day unavailability
      if (memberUnavail.has(`${dateStr}|`)) continue;
      // Check service-specific unavailability
      if (memberUnavail.has(`${dateStr}|${svc}`)) continue;
      available++;
    }
  }
  return available;
}

export default function StepDistribution({
  roleTypes,
  personPool,
  memberNames,
  unavailabilities,
  startDate,
  endDate,
  days,
  weights,
  setWeights,
}: StepDistributionProps) {
  const totalSlots = useMemo(
    () => countTotalSlots(startDate, endDate, days),
    [startDate, endDate, days]
  );

  // Build per-roleType member data with availability and weights
  const roleData = useMemo(() => {
    const activeRoleTypes = roleTypes.filter((rt) => rt.countPerService > 0);

    return activeRoleTypes.map((rt) => {
      const memberIds = personPool[String(rt.id)] || [];
      const slotsPerRole = totalSlots * rt.countPerService;

      // Initialize base member data
      const membersBase = memberIds.map((id) => {
        const available = countAvailableSlots(id, startDate, endDate, days, unavailabilities);
        const weight = weights[String(id)] ?? 100; // Default to 100% (equal priority)
        return {
          id,
          name: memberNames[id] || `#${id}`,
          available,
          weight
        };
      });

      membersBase.sort((a, b) => a.name.localeCompare(b.name, 'ro'));

      // Accurate redistribution logic for preview
      const targets = new Map<number, number>();
      let slotsToDistribute = slotsPerRole;
      let availableMembers = [...membersBase];

      while (slotsToDistribute > 0.01 && availableMembers.length > 0) {
        const totalWeight = availableMembers.reduce((sum, m) => sum + m.weight, 0);
        if (totalWeight === 0) break;

        let cappedAny = false;
        const currentBatch = [...availableMembers];

        for (const m of currentBatch) {
          const share = slotsToDistribute * (m.weight / totalWeight);
          if (share >= m.available) {
            targets.set(m.id, m.available);
            slotsToDistribute -= m.available;
            availableMembers = availableMembers.filter((am) => am.id !== m.id);
            cappedAny = true;
          }
        }

        if (!cappedAny) {
          for (const m of availableMembers) {
            targets.set(m.id, slotsToDistribute * (m.weight / totalWeight));
          }
          slotsToDistribute = 0;
        }
      }

      const membersWithExpected = membersBase.map((m) => {
        const target = targets.get(m.id) ?? 0;
        return {
          ...m,
          expectedLo: Math.floor(target),
          expectedHi: Math.ceil(target)
        };
      });

      return { roleType: rt, members: membersWithExpected, slotsPerRole };
    });
  }, [roleTypes, personPool, memberNames, unavailabilities, startDate, endDate, days, weights, totalSlots]);

  const handleWeightChange = (memberId: number, value: number) => {
    setWeights({ ...weights, [String(memberId)]: value });
  };

  const handleReset = () => {
    setWeights({});
  };

  return (
    <div>
      <h2 className="text-lg font-semibold text-slate-900 mb-1">Distribuție asignări</h2>
      <p className="text-sm text-slate-500 mb-4">
        Greutatea implicită este 100% (prioritate egală). Ajustează sliderul pentru a oferi un "boost" unei persoane.
      </p>

      <div className="flex justify-end mb-3">
        <button
          type="button"
          onClick={handleReset}
          className="text-xs text-brand-ink hover:text-brand-deep"
        >
          Resetează la 100%
        </button>
      </div>

      {roleData.map(({ roleType, members, slotsPerRole }) => (
        <div key={roleType.id} className="mb-6">
          <h3 className="text-sm font-semibold text-slate-700 mb-2">
            {roleType.name}
            <span className="font-normal text-slate-400 ml-2">
              ({slotsPerRole} sloturi totale, {roleType.countPerService} per serviciu)
            </span>
          </h3>

          <div className="space-y-3">
            {members.map((m) => {
              const isModified = weights[String(m.id)] !== undefined;
              return (
                <div key={m.id} className="flex items-center gap-3">
                  <div className="w-40 text-sm text-slate-900 truncate" title={m.name}>
                    {m.name}
                  </div>
                  <div className="text-xs text-slate-400 w-16 text-right">
                    {m.available}/{totalSlots}
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={200}
                    step={5}
                    value={m.weight}
                    onChange={(e) => handleWeightChange(m.id, parseInt(e.target.value))}
                    className="flex-1 h-2 accent-focus"
                  />
                  <span className={`text-xs w-10 text-right ${isModified ? 'text-brand-ink font-medium' : 'text-slate-500'}`}>
                    {m.weight}%
                  </span>
                  <span className="text-sm font-medium text-slate-700 w-20 text-right">
                    {m.expectedLo === m.expectedHi ? `${m.expectedLo}×` : `${m.expectedLo}-${m.expectedHi}×`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ))}

      <div className="mt-2 p-3 bg-slate-50 rounded-lg">
        <p className="text-xs text-slate-500">
          <strong>Cum funcționează:</strong> Toate persoanele încep cu 100% (prioritate egală).
          Valorile mai mici reduc prioritatea, iar cele mai mari oferă un boost. Algoritmul va încerca să respecte
          aceste proporții pentru toate sloturile în care persoana <strong>este disponibilă</strong>.
        </p>
      </div>
    </div>
  );
}
