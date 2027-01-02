'use client';

import { useState, useMemo } from 'react';
import { formatDateISO } from '@/lib/dateUtils';
import { schedulesApi } from '@/lib/api/schedules';
import { MemberWithMinistryRole } from '@/lib/api/ministryRoles';
import { RoleTypeConfig } from './StepRoleTypes';
import { PersonPool } from './StepPersonSelection';
import { DayConfig } from './StepPeriod';
import { formatServiceLabel } from '@/lib/serviceLabel';

// ─── Types ──────────────────────────────────────────────────────────────────

// Key format: "date|service" for service-specific, or "date|" for whole-day
type UnavailKey = string;

function makeKey(date: string, service: string | null): UnavailKey {
  return `${date}|${service ?? ''}`;
}

// ─── Helpers ────────────────────────────────────────────────────────────────

const DAY_NAMES_SHORT = ['Du', 'Lu', 'Ma', 'Mi', 'Jo', 'Vi', 'Sa'];

interface ServiceDate {
  date: string;
  dayOfWeek: number;
  services: string[];
}

function getServiceDates(startDate: string, endDate: string, days: DayConfig[]): ServiceDate[] {
  const result: ServiceDate[] = [];
  const dayMap = new Map<number, string[]>();
  for (const d of days) {
    dayMap.set(d.dayOfWeek, d.services.filter((s) => s.trim()));
  }

  const current = new Date(startDate + 'T12:00:00');
  const end = new Date(endDate + 'T12:00:00');

  while (current <= end) {
    const dow = current.getDay();
    const services = dayMap.get(dow);
    if (services && services.length > 0) {
      result.push({
        date: formatDateISO(current),
        dayOfWeek: dow,
        services,
      });
    }
    current.setDate(current.getDate() + 1);
  }
  return result;
}

function formatDateRo(dateStr: string): string {
  const d = new Date(dateStr + 'T12:00:00');
  return d.toLocaleDateString('ro-RO', { day: '2-digit', month: 'short' });
}

// ─── Step 4: Unavailabilities ───────────────────────────────────────────────

interface StepUnavailabilitiesProps {
  roleTypes: RoleTypeConfig[];
  personPool: PersonPool;
  membersByRole: Record<number, MemberWithMinistryRole[]>;
  allMembers: MemberWithMinistryRole[];
  startDate: string;
  endDate: string;
  days: DayConfig[];
  unavailabilities: Record<number, Set<string>>;
  setUnavailabilities: React.Dispatch<React.SetStateAction<Record<number, Set<string>>>>;
}

export default function StepUnavailabilities({
  roleTypes,
  personPool,
  membersByRole,
  allMembers,
  startDate,
  endDate,
  days,
  unavailabilities,
  setUnavailabilities,
}: StepUnavailabilitiesProps) {
  const [toggling, setToggling] = useState<string | null>(null);

  // Compute all service dates from configured days
  const serviceDates = useMemo(
    () => getServiceDates(startDate, endDate, days),
    [startDate, endDate, days]
  );

  // All unique service labels across all days
  const allServices = useMemo(() => {
    const set = new Set<string>();
    for (const d of days) {
      for (const s of d.services) {
        if (s.trim()) set.add(s);
      }
    }
    return Array.from(set);
  }, [days]);

  const toggleUnavailability = async (
    memberId: number,
    date: string,
    service: string
  ) => {
    const toggleKey = `${memberId}-${date}-${service}`;
    if (toggling === toggleKey) return;
    setToggling(toggleKey);

    const unavailKey = makeKey(date, service);

    try {
      const memberKeys = unavailabilities[memberId] || new Set<string>();
      if (memberKeys.has(unavailKey)) {
        await schedulesApi.removeUnavailability(memberId, date, service);
        const newSet = new Set(memberKeys);
        newSet.delete(unavailKey);
        setUnavailabilities((prev) => ({ ...prev, [memberId]: newSet }));
      } else {
        await schedulesApi.setUnavailability(memberId, date, undefined, service);
        const newSet = new Set(memberKeys);
        newSet.add(unavailKey);
        setUnavailabilities((prev) => ({ ...prev, [memberId]: newSet }));
      }
    } catch (error) {
      console.error('Failed to toggle unavailability:', error);
    } finally {
      setToggling(null);
    }
  };

  const findMember = (memberId: number): MemberWithMinistryRole | undefined => {
    for (const members of Object.values(membersByRole)) {
      const found = members.find((m) => m.id === memberId);
      if (found) return found;
    }
    return allMembers.find((m) => m.id === memberId);
  };

  // Collect all unique selected member IDs across all role types
  const allSelectedMembers = useMemo(() => {
    const seen = new Set<number>();
    const result: { memberId: number; roleTypeNames: string[] }[] = [];
    for (const rt of roleTypes) {
      if (rt.countPerService <= 0) continue;
      const ids = personPool[String(rt.id)] || [];
      for (const id of ids) {
        if (!seen.has(id)) {
          seen.add(id);
          result.push({ memberId: id, roleTypeNames: [rt.name] });
        } else {
          const existing = result.find((r) => r.memberId === id);
          if (existing) existing.roleTypeNames.push(rt.name);
        }
      }
    }
    return result;
  }, [roleTypes, personPool]);

  if (serviceDates.length === 0) {
    return (
      <div className="text-center py-8 text-slate-500">
        Nu există date de serviciu în perioada selectată.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold text-slate-900">Indisponibilități</h2>
      <p className="text-sm text-slate-600">
        Click pe o celulă pentru a marca indisponibilitatea. Se afișează doar zilele cu servicii programate. Indisponibilitățile pentru întreaga zi sunt preluate automat și nu pot fi modificate aici.
      </p>

      {allSelectedMembers.map(({ memberId, roleTypeNames }) => {
        const member = findMember(memberId);
        const memberKeys = unavailabilities[memberId] || new Set<string>();
        const unavailCount = memberKeys.size;

        return (
          <div key={memberId} className="bg-slate-50 p-4 rounded-lg">
            <div className="flex items-center gap-2 mb-3">
              <span className="font-medium text-slate-800">
                {member?.full_name || `Membru #${memberId}`}
              </span>
              <span className="text-xs text-slate-500">
                ({roleTypeNames.join(', ')})
              </span>
              {unavailCount > 0 && (
                <span className="text-xs text-red-500 bg-red-50 px-2 py-0.5 rounded-full">
                  {unavailCount} indisponibil
                </span>
              )}
            </div>

            {/* Service dates table */}
            <div className="overflow-x-auto">
              <table className="text-xs w-full">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className="text-left py-1 pr-3 text-slate-500 font-medium min-w-[100px]">
                      Data
                    </th>
                    {allServices.map((svc) => (
                      <th key={svc} className="text-center py-1 px-2 text-slate-500 font-medium">
                        {formatServiceLabel(svc)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {serviceDates.map((sd) => (
                    <tr key={sd.date} className="border-b border-slate-100">
                      <td className="py-1 pr-3 text-slate-700 whitespace-nowrap">
                        <span className="font-medium">{DAY_NAMES_SHORT[sd.dayOfWeek]}</span>{' '}
                        {formatDateRo(sd.date)}
                      </td>
                      {allServices.map((svc) => {
                        // Only show toggle if this service exists on this day
                        const hasService = sd.services.includes(svc);
                        if (!hasService) {
                          return (
                            <td key={svc} className="text-center py-1 px-2">
                              <span className="text-slate-300">-</span>
                            </td>
                          );
                        }

                        const unavailKey = makeKey(sd.date, svc);
                        const wholeDay = memberKeys.has(makeKey(sd.date, null));
                        const isUnavail = wholeDay || memberKeys.has(unavailKey);
                        const isToggling =
                          toggling === `${memberId}-${sd.date}-${svc}`;

                        return (
                          <td key={svc} className="text-center py-1 px-2">
                            <button
                              type="button"
                              disabled={isToggling || wholeDay}
                              onClick={() =>
                                toggleUnavailability(memberId, sd.date, svc)
                              }
                              className={`size-11 rounded-lg text-sm font-medium transition ${isUnavail
                                  ? 'bg-red-700 text-white hover:bg-red-800'
                                  : 'bg-green-100 text-green-700 hover:bg-green-200 border border-green-300'
                                } ${isToggling ? 'opacity-50' : ''}`}
                              title={
                                wholeDay ? 'Indisponibil pentru întreaga zi' : isUnavail
                                  ? `${member?.full_name} indisponibil ${formatServiceLabel(svc)} ${formatDateRo(sd.date)}`
                                  : `${member?.full_name} disponibil ${formatServiceLabel(svc)} ${formatDateRo(sd.date)}`
                              }
                            >
                              {isUnavail ? '✗' : '✓'}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}

      {allSelectedMembers.length === 0 && (
        <div className="text-center py-8 text-slate-500">
          Nicio persoană selectată.
        </div>
      )}
    </div>
  );
}
