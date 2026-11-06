'use client';

import { useMemo, useState, useCallback, useEffect, useRef } from 'react';
import { Schedule, schedulesApi, MemberUnavailability } from '@/lib/api/schedules';
import { formatServiceLabel } from '@/lib/serviceLabel';

interface ScheduleStatsProps {
  schedule: Schedule;
}

type SortKey = string;
type SortDir = 'asc' | 'desc';

const ROLE_SORT: Record<string, number> = { 'Predică': 0, 'Indemn': 1, 'Îndemn': 1 };

const DAY_NAMES_SHORT: Record<number, string> = {
  0: 'Dum', 1: 'Lun', 2: 'Mar', 3: 'Mie', 4: 'Joi', 5: 'Vin', 6: 'Sâm',
};

function formatDateShort(dateStr: string): string {
  const d = new Date(dateStr + 'T12:00:00');
  const day = DAY_NAMES_SHORT[d.getDay()] || '';
  const num = d.getDate();
  const mon = d.toLocaleDateString('ro-RO', { month: 'short' });
  return `${day} ${num} ${mon}`;
}

// ─── Tooltip component ───────────────────────────────────────────────────────

interface TooltipProps {
  lines: string[];
  accent: 'indigo' | 'amber' | 'orange';
  children: React.ReactNode;
}

function Tooltip({ lines, accent, children }: TooltipProps) {
  const [visible, setVisible] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const [openLeft, setOpenLeft] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  if (lines.length === 0) return <>{children}</>;

  const bg: Record<string, string> = {
    indigo: 'bg-indigo-900 border-indigo-700',
    amber: 'bg-amber-900 border-amber-700',
    orange: 'bg-orange-900 border-orange-700',
  };
  const arrowDown: Record<string, string> = {
    indigo: 'border-t-indigo-900',
    amber: 'border-t-amber-900',
    orange: 'border-t-orange-900',
  };
  const arrowUp: Record<string, string> = {
    indigo: 'border-b-indigo-900',
    amber: 'border-b-amber-900',
    orange: 'border-b-orange-900',
  };

  const handleMouseEnter = () => {
    if (ref.current) {
      const rect = ref.current.getBoundingClientRect();
      // Open upward if less than 180px below
      setOpenUp(window.innerHeight - rect.bottom < 180);
      // Open leftward if less than 240px to the right
      setOpenLeft(window.innerWidth - rect.right < 240);
    }
    setVisible(true);
  };

  // Horizontal positioning classes
  const hPos = openLeft
    ? 'right-0 translate-x-0'       // align to right edge of trigger
    : 'left-1/2 -translate-x-1/2';  // centered

  // Arrow horizontal position
  const arrowH = openLeft ? 'right-3' : 'left-1/2 -translate-x-1/2';

  return (
    <div
      ref={ref}
      className="relative inline-block"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={() => setVisible(false)}
    >
      <span className="cursor-default underline decoration-dotted decoration-current/40">{children}</span>
      {visible && (
        <div
          className={`absolute z-[200] min-w-max max-w-[220px] rounded-xl border shadow-xl px-3 py-2 text-white text-xs leading-relaxed ${bg[accent]} ${hPos} ${
            openUp ? 'bottom-full mb-2' : 'top-full mt-2'
          }`}
        >
          {/* Arrow */}
          {openUp ? (
            <div className={`absolute top-full ${arrowH} border-4 border-transparent ${arrowDown[accent]}`} />
          ) : (
            <div className={`absolute bottom-full ${arrowH} border-4 border-transparent ${arrowUp[accent]}`} />
          )}
          {lines.map((line, i) => (
            <div key={i} className="whitespace-nowrap">{line}</div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Main component ──────────────────────────────────────────────────────────

export default function ScheduleStats({ schedule }: ScheduleStatsProps) {
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [unavailData, setUnavailData] = useState<MemberUnavailability[]>([]);

  // Build rows + slot detail index (member → colKey → sorted date strings)
  const { services, roleTypes, rows, allMemberIds, slotDetails } = useMemo(() => {
    const svcSet = new Set<string>();
    for (const day of schedule.config.days) {
      for (const svc of day.services) svcSet.add(svc);
    }
    const services = [...svcSet];
    const roleTypes = schedule.config.roleTypes;

    const memberMap = new Map<number, { id: number; name: string; counts: Record<string, number> }>();
    // slotDetails: memberId → colKey → list of "Dum 15 apr — Dimineata"
    const slotDetails = new Map<number, Map<string, string[]>>();

    for (const slot of schedule.slots || []) {
      if (!slot.member_id || !slot.member_name) continue;
      // Use roleType name from config (matching by ID) for consistent column keys
      const rtName = roleTypes.find((rt) => rt.id === slot.role_type_id)?.name || slot.role_type_name || '?';

      if (!memberMap.has(slot.member_id)) {
        memberMap.set(slot.member_id, { id: slot.member_id, name: slot.member_name, counts: {} });
        slotDetails.set(slot.member_id, new Map());
      }
      const entry = memberMap.get(slot.member_id)!;
      const details = slotDetails.get(slot.member_id)!;

      const svcKey = `${rtName}|${slot.service_label}`;
      const totalKey = `${rtName}|total`;
      entry.counts[svcKey] = (entry.counts[svcKey] || 0) + 1;
      entry.counts[totalKey] = (entry.counts[totalKey] || 0) + 1;

      const dateStr = slot.slot_date.slice(0, 10);
      const line = `${formatDateShort(dateStr)} — ${formatServiceLabel(slot.service_label)}`;

      if (!details.has(svcKey)) details.set(svcKey, []);
      details.get(svcKey)!.push(line);

      if (!details.has(totalKey)) details.set(totalKey, []);
      details.get(totalKey)!.push(line);
    }

    // Sort detail lines chronologically (they're already in slot order from DB)
    for (const [, detailMap] of slotDetails) {
      for (const [key, lines] of detailMap) {
        detailMap.set(key, [...new Set(lines)].sort());
      }
    }

    const allMemberIds = [...memberMap.keys()];
    return { services, roleTypes, rows: [...memberMap.values()], allMemberIds, slotDetails };
  }, [schedule]);

  // Compute total service slots in the schedule period
  const totalServiceSlots = useMemo(() => {
    const dayMap = new Map<number, string[]>();
    for (const d of schedule.config.days) dayMap.set(d.dayOfWeek, d.services);
    const start = new Date(schedule.start_date.slice(0, 10) + 'T12:00:00');
    const end = new Date(schedule.end_date.slice(0, 10) + 'T12:00:00');
    let count = 0;
    for (const cur = new Date(start); cur <= end; cur.setDate(cur.getDate() + 1)) {
      const svcs = dayMap.get(cur.getDay());
      if (svcs) count += svcs.length;
    }
    return count;
  }, [schedule]);

  // Fetch unavailabilities
  useEffect(() => {
    if (allMemberIds.length === 0) return;
    const startDate = schedule.start_date.slice(0, 10);
    const endDate = schedule.end_date.slice(0, 10);
    schedulesApi.getUnavailabilities(allMemberIds, startDate, endDate).then((res) => {
      if (res.success && res.data) setUnavailData(res.data);
    });
  }, [allMemberIds, schedule]);

  // Build unavail counts + detail lines per member
  const { unavailCounts, unavailDetails } = useMemo(() => {
    const dayMap = new Map<number, string[]>();
    for (const d of schedule.config.days) dayMap.set(d.dayOfWeek, d.services);

    const counts: Record<number, number> = {};
    const details: Record<number, string[]> = {};

    for (const item of unavailData) {
      const memberId = item.member_id;
      const dateStr = item.unavailable_date.slice(0, 10);
      const date = new Date(dateStr + 'T12:00:00');
      const svcs = dayMap.get(date.getDay());
      if (!svcs) continue;

      if (!counts[memberId]) counts[memberId] = 0;
      if (!details[memberId]) details[memberId] = [];

      if (item.service_label === null) {
        counts[memberId] += svcs.length;
        details[memberId].push(`${formatDateShort(dateStr)} — toată ziua`);
      } else if (svcs.includes(item.service_label)) {
        counts[memberId] += 1;
        details[memberId].push(`${formatDateShort(dateStr)} — ${formatServiceLabel(item.service_label)}`);
      }
    }

    // Sort chronologically
    for (const id of Object.keys(details)) {
      details[Number(id)] = details[Number(id)].sort();
    }

    return { unavailCounts: counts, unavailDetails: details };
  }, [unavailData, schedule.config.days]);

  const columns = useMemo(() => {
    const cols: { label: string; key: string; roleTypeName: string; isTotal: boolean }[] = [];
    const sorted = [...roleTypes].sort((a, b) => (ROLE_SORT[a.name] ?? 99) - (ROLE_SORT[b.name] ?? 99));
    for (const rt of sorted) {
      cols.push({ label: `${rt.name} Total`, key: `${rt.name}|total`, roleTypeName: rt.name, isTotal: true });
      for (const svc of services) {
        cols.push({ label: `${rt.name} ${formatServiceLabel(svc)}`, key: `${rt.name}|${svc}`, roleTypeName: rt.name, isTotal: false });
      }
    }
    return cols;
  }, [roleTypes, services]);

  const sortedRows = useMemo(() => {
    const sorted = [...rows];
    sorted.sort((a, b) => {
      if (sortKey === 'name') {
        const cmp = a.name.localeCompare(b.name, 'ro');
        return sortDir === 'asc' ? cmp : -cmp;
      }
      if (sortKey === 'unavail') {
        const diff = (unavailCounts[a.id] || 0) - (unavailCounts[b.id] || 0);
        return sortDir === 'asc' ? diff : -diff;
      }
      const diff = (a.counts[sortKey] || 0) - (b.counts[sortKey] || 0);
      return sortDir === 'asc' ? diff : -diff;
    });
    return sorted;
  }, [rows, sortKey, sortDir, unavailCounts]);

  const handleSort = useCallback((key: string) => {
    setSortKey((prev) => {
      if (prev === key) {
        setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
        return prev;
      }
      setSortDir(key === 'name' ? 'asc' : 'desc');
      return key;
    });
  }, []);

  if (rows.length === 0) return null;

  const arrow = (key: string) => (sortKey === key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '');

  return (
    <div className="bg-white rounded-2xl shadow-sm overflow-hidden border border-line">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200">
            <thead>
              <tr>
                <th
                  onClick={() => handleSort('name')}
                  className="px-4 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-[0.08em] cursor-pointer hover:text-slate-700 select-none border-b border-slate-200 bg-slate-50 whitespace-nowrap"
                >
                  Persoană{arrow('name')}
                </th>
                {columns.map((col) => {
                  const isPredica = col.roleTypeName === 'Predică';
                  return (
                    <th
                      key={col.key}
                      onClick={() => handleSort(col.key)}
                      className={`px-3 py-2 text-center text-xs font-semibold uppercase cursor-pointer select-none whitespace-nowrap border-b ${
                        isPredica
                          ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:text-indigo-900'
                          : 'bg-amber-50 text-amber-700 border-amber-200 hover:text-amber-900'
                      }`}
                    >
                      {col.label}{arrow(col.key)}
                    </th>
                  );
                })}
                <th
                  onClick={() => handleSort('unavail')}
                  className="px-3 py-2 text-center text-xs font-semibold text-slate-500 uppercase tracking-[0.08em] cursor-pointer hover:text-slate-700 select-none whitespace-nowrap border-b border-slate-200 bg-slate-50"
                  title={`Din ${totalServiceSlots} slujbe posibile`}
                >
                  Indispon.{arrow('unavail')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {sortedRows.map((row) => {
                const unavail = unavailCounts[row.id] || 0;
                const memberDetails = slotDetails.get(row.id);
                return (
                  <tr key={row.name} className="hover:bg-slate-50">
                    <td className="px-4 py-2 text-sm font-medium text-slate-900 whitespace-nowrap">{row.name}</td>
                    {columns.map((col) => {
                      const count = row.counts[col.key] || 0;
                      const isPredica = col.roleTypeName === 'Predică';
                      const tooltipLines = count > 0 ? (memberDetails?.get(col.key) || []) : [];
                      return (
                        <td
                          key={col.key}
                          className={`px-3 py-2 text-sm text-center ${col.isTotal ? 'font-semibold' : ''} ${
                            count === 0
                              ? isPredica ? 'text-indigo-200' : 'text-amber-200'
                              : isPredica ? 'text-indigo-700' : 'text-amber-700'
                          } ${isPredica ? 'bg-indigo-50/40' : ''}`}
                        >
                          <Tooltip lines={tooltipLines} accent={isPredica ? 'indigo' : 'amber'}>
                            {count}
                          </Tooltip>
                        </td>
                      );
                    })}
                    <td className={`px-3 py-2 text-sm text-center ${unavail > 0 ? 'text-orange-600 font-medium' : 'text-slate-300'}`}>
                      <Tooltip lines={unavailDetails[row.id] || []} accent="orange">
                        {unavail > 0 ? `${unavail}/${totalServiceSlots}` : '0'}
                      </Tooltip>
                    </td>
                  </tr>
                );
              })}
            </tbody>
        </table>
      </div>
    </div>
  );
}
