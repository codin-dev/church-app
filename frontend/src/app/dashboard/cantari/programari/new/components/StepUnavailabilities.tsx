'use client';

import { useState, useMemo } from 'react';
import { formatDateISO } from '@/lib/dateUtils';
import { schedulesApi } from '@/lib/api/schedules';
import { SingingGroup } from '@/lib/api/singingGroups';
import { DayConfig } from './StepPeriod';
import { formatServiceLabel } from '@/lib/serviceLabel';

// ─── Types ──────────────────────────────────────────────────────────────────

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

// ─── Unique member type ─────────────────────────────────────────────────────

interface UniqueMember {
  memberId: number;
  memberName: string;
  groupName: string;
  voiceType: string;
  isFloating: boolean;
  serviceRestriction: string | null;
}

// ─── Component ──────────────────────────────────────────────────────────────

interface StepUnavailabilitiesProps {
  groups: SingingGroup[];
  selectedGroupIds: number[];
  startDate: string;
  endDate: string;
  days: DayConfig[];
  unavailabilities: Record<number, Set<string>>;
  setUnavailabilities: React.Dispatch<React.SetStateAction<Record<number, Set<string>>>>;
}

export default function StepUnavailabilities({
  groups,
  selectedGroupIds,
  startDate,
  endDate,
  days,
  unavailabilities,
  setUnavailabilities,
}: StepUnavailabilitiesProps) {
  const [toggling, setToggling] = useState<string | null>(null);

  const serviceDates = useMemo(
    () => getServiceDates(startDate, endDate, days),
    [startDate, endDate, days]
  );

  const allServices = useMemo(() => {
    const set = new Set<string>();
    for (const d of days) {
      for (const s of d.services) {
        if (s.trim()) set.add(s);
      }
    }
    return Array.from(set);
  }, [days]);

  const uniqueMembers = useMemo(() => {
    const seen = new Set<number>();
    const result: UniqueMember[] = [];
    const selectedGroups = groups.filter((g) => selectedGroupIds.includes(g.id));
    for (const group of selectedGroups) {
      for (const m of group.members) {
        if (!seen.has(m.member_id)) {
          seen.add(m.member_id);
          result.push({
            memberId: m.member_id,
            memberName: m.member_name,
            groupName: group.name,
            voiceType: m.voice_type,
            isFloating: m.is_floating,
            serviceRestriction: m.service_restriction,
          });
        }
      }
    }
    return result;
  }, [groups, selectedGroupIds]);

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
        Click pe o celulă pentru a marca indisponibilitatea. Se afișează doar zilele cu servicii programate.
      </p>

      {uniqueMembers.map((member) => {
        const memberKeys = unavailabilities[member.memberId] || new Set<string>();
        const unavailCount = memberKeys.size;

        return (
          <div key={member.memberId} className="bg-slate-50 p-4 rounded-lg">
            <div className="flex items-center gap-2 mb-3">
              <span className="font-medium text-slate-800">
                {member.memberName}
              </span>
              <span className="text-xs text-slate-500">
                ({member.groupName} - {member.voiceType})
              </span>
              {member.isFloating && (
                <span className="text-xs text-brand-ink bg-brand-50 px-2 py-0.5 rounded-full">
                  flotant
                </span>
              )}
              {unavailCount > 0 && (
                <span className="text-xs text-red-500 bg-red-50 px-2 py-0.5 rounded-full">
                  {unavailCount} indisponibil
                </span>
              )}
            </div>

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
                        const hasService = sd.services.includes(svc);
                        const isRestricted = member.isFloating &&
                          member.serviceRestriction &&
                          member.serviceRestriction !== svc;

                        if (!hasService || isRestricted) {
                          return (
                            <td key={svc} className="text-center py-1 px-2">
                              <span className="text-slate-300">-</span>
                            </td>
                          );
                        }

                        const unavailKey = makeKey(sd.date, svc);
                        const isUnavail = memberKeys.has(unavailKey);
                        const isToggling =
                          toggling === `${member.memberId}-${sd.date}-${svc}`;

                        return (
                          <td key={svc} className="text-center py-1 px-2">
                            <button
                              type="button"
                              disabled={isToggling}
                              onClick={() =>
                                toggleUnavailability(member.memberId, sd.date, svc)
                              }
                              className={`size-11 rounded-lg text-sm font-medium transition ${isUnavail
                                  ? 'bg-red-700 text-white hover:bg-red-800'
                                  : 'bg-green-100 text-green-700 hover:bg-green-200 border border-green-300'
                                } ${isToggling ? 'opacity-50' : ''}`}
                              title={
                                isUnavail
                                  ? `${member.memberName} indisponibil ${formatServiceLabel(svc)} ${formatDateRo(sd.date)}`
                                  : `${member.memberName} disponibil ${formatServiceLabel(svc)} ${formatDateRo(sd.date)}`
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

      {uniqueMembers.length === 0 && (
        <div className="text-center py-8 text-slate-500">
          Nicio persoană selectată.
        </div>
      )}
    </div>
  );
}
