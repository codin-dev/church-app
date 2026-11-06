'use client';

import { useMemo, useState, useCallback, useEffect, useRef } from 'react';
import { SingingGroupSchedule, SingingGroup } from '@/lib/api/singingGroups';
import { schedulesApi } from '@/lib/api/schedules';
import { formatServiceLabel } from '@/lib/serviceLabel';

interface ScheduleStatsProps {
  schedule: SingingGroupSchedule;
  groups: SingingGroup[];
}

type SortKey = string;
type SortDir = 'asc' | 'desc';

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

function Tooltip({ lines, children }: { lines: string[]; children: React.ReactNode }) {
  const [visible, setVisible] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const [openLeft, setOpenLeft] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  if (lines.length === 0) return <>{children}</>;

  const handleMouseEnter = () => {
    if (ref.current) {
      const rect = ref.current.getBoundingClientRect();
      setOpenUp(window.innerHeight - rect.bottom < 180);
      setOpenLeft(window.innerWidth - rect.right < 240);
    }
    setVisible(true);
  };

  const hPos = openLeft ? 'right-0 translate-x-0' : 'left-1/2 -translate-x-1/2';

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
          className={`absolute z-[200] min-w-max max-w-[220px] rounded-xl border shadow-xl px-3 py-2 bg-slate-900 text-white text-xs leading-relaxed border-slate-700 ${hPos} ${
            openUp ? 'bottom-full mb-2' : 'top-full mt-2'
          }`}
        >
          {lines.map((line, i) => (
            <div key={i} className="whitespace-nowrap">{line}</div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Stats calculation ───────────────────────────────────────────────────────

interface MemberStat {
  id: number;
  name: string;
  groupName: string;
  total: number;
  dimineata: number;
  seara: number;
  details: { total: string[]; dimineata: string[]; seara: string[] };
}

function buildStats(schedule: SingingGroupSchedule, groups: SingingGroup[]): MemberStat[] {
  const memberStats = new Map<number, MemberStat>();

  // Build override maps
  const overriddenInSlot = new Map<number, Set<number>>();
  const replacementsInSlot = new Map<number, { memberId: number; originalMemberId: number }[]>();

  for (const ov of schedule.overrides || []) {
    if (!overriddenInSlot.has(ov.slot_id)) overriddenInSlot.set(ov.slot_id, new Set());
    overriddenInSlot.get(ov.slot_id)!.add(ov.original_member_id);
    if (ov.replacement_member_id) {
      if (!replacementsInSlot.has(ov.slot_id)) replacementsInSlot.set(ov.slot_id, []);
      replacementsInSlot.get(ov.slot_id)!.push({ memberId: ov.replacement_member_id, originalMemberId: ov.original_member_id });
    }
  }

  const groupMap = new Map(groups.map(g => [g.id, g]));

  for (const slot of schedule.slots || []) {
    const group = groupMap.get(slot.singing_group_id);
    if (!group) continue;

    const dateStr = slot.slot_date.includes('T') ? slot.slot_date.split('T')[0] : slot.slot_date;
    const dateLabel = formatDateShort(dateStr);
    const overridden = overriddenInSlot.get(slot.id) || new Set();

    // Active members of this group for this service
    const activeMembers = group.members.filter(m => {
      if (!m.is_floating) return true;
      if (!m.service_restriction) return true;
      return m.service_restriction === slot.service_label;
    });

    // Count regular (non-overridden) members
    for (const member of activeMembers) {
      if (overridden.has(member.member_id)) continue;

      if (!memberStats.has(member.member_id)) {
        memberStats.set(member.member_id, {
          id: member.member_id, name: member.member_name, groupName: group.name,
          total: 0, dimineata: 0, seara: 0,
          details: { total: [], dimineata: [], seara: [] },
        });
      }
      const s = memberStats.get(member.member_id)!;
      s.total++;
      s.details.total.push(`${dateLabel} — ${formatServiceLabel(slot.service_label)}`);
      if (slot.service_label === 'Dimineata') { s.dimineata++; s.details.dimineata.push(dateLabel); }
      if (slot.service_label === 'Seara') { s.seara++; s.details.seara.push(dateLabel); }
    }

    // Count replacement members
    const replacements = replacementsInSlot.get(slot.id) || [];
    for (const repl of replacements) {
      let replName = '';
      let replGroupName = '';
      for (const g of groups) {
        const m = g.members.find(mem => mem.member_id === repl.memberId);
        if (m) { replName = m.member_name; replGroupName = g.name; break; }
      }
      if (!replName) continue;

      if (!memberStats.has(repl.memberId)) {
        memberStats.set(repl.memberId, {
          id: repl.memberId, name: replName, groupName: replGroupName,
          total: 0, dimineata: 0, seara: 0,
          details: { total: [], dimineata: [], seara: [] },
        });
      }
      const s = memberStats.get(repl.memberId)!;
      s.total++;
      s.details.total.push(`${dateLabel} — ${formatServiceLabel(slot.service_label)} (înlocuitor)`);
      if (slot.service_label === 'Dimineata') { s.dimineata++; s.details.dimineata.push(`${dateLabel} (inl.)`); }
      if (slot.service_label === 'Seara') { s.seara++; s.details.seara.push(`${dateLabel} (inl.)`); }
    }
  }

  return [...memberStats.values()];
}

// ─── Main component ──────────────────────────────────────────────────────────

export default function ScheduleStats({ schedule, groups }: ScheduleStatsProps) {
  const [collapsed, setCollapsed] = useState(true);
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [unavailCounts, setUnavailCounts] = useState<Record<number, number>>({});
  const [unavailDetails, setUnavailDetails] = useState<Record<number, string[]>>({});

  const stats = useMemo(() => buildStats(schedule, groups), [schedule, groups]);

  const totalServiceSlots = useMemo(() => (schedule.slots || []).length, [schedule.slots]);

  // Fetch unavailabilities when expanded
  useEffect(() => {
    if (collapsed || stats.length === 0) return;
    const memberIds = stats.map(s => s.id);
    const startDate = schedule.start_date.slice(0, 10);
    const endDate = schedule.end_date.slice(0, 10);
    schedulesApi.getUnavailabilities(memberIds, startDate, endDate).then(res => {
      if (res.success && res.data) {
        const counts: Record<number, number> = {};
        const details: Record<number, string[]> = {};
        for (const item of res.data) {
          const memberId = item.member_id;
          if (!counts[memberId]) counts[memberId] = 0;
          if (!details[memberId]) details[memberId] = [];
          const dateStr = item.unavailable_date.slice(0, 10);
          if (item.service_label === null) {
            counts[memberId] += 2;
            details[memberId].push(`${formatDateShort(dateStr)} — toata ziua`);
          } else {
            counts[memberId] += 1;
            details[memberId].push(`${formatDateShort(dateStr)} — ${formatServiceLabel(item.service_label)}`);
          }
        }
        setUnavailCounts(counts);
        setUnavailDetails(details);
      }
    });
  }, [collapsed, stats, schedule.start_date, schedule.end_date]);

  const sortedStats = useMemo(() => {
    const sorted = [...stats];
    sorted.sort((a, b) => {
      if (sortKey === 'name') return sortDir === 'asc' ? a.name.localeCompare(b.name, 'ro') : b.name.localeCompare(a.name, 'ro');
      if (sortKey === 'group') return sortDir === 'asc' ? a.groupName.localeCompare(b.groupName, 'ro') : b.groupName.localeCompare(a.groupName, 'ro');
      if (sortKey === 'unavail') return sortDir === 'asc' ? (unavailCounts[a.id] || 0) - (unavailCounts[b.id] || 0) : (unavailCounts[b.id] || 0) - (unavailCounts[a.id] || 0);
      const valA = sortKey === 'total' ? a.total : sortKey === 'dimineata' ? a.dimineata : a.seara;
      const valB = sortKey === 'total' ? b.total : sortKey === 'dimineata' ? b.dimineata : b.seara;
      return sortDir === 'asc' ? valA - valB : valB - valA;
    });
    return sorted;
  }, [stats, sortKey, sortDir, unavailCounts]);

  const handleSort = useCallback((key: string) => {
    setSortKey(prev => {
      if (prev === key) { setSortDir(d => d === 'asc' ? 'desc' : 'asc'); return prev; }
      setSortDir(key === 'name' || key === 'group' ? 'asc' : 'desc');
      return key;
    });
  }, []);

  if (stats.length === 0) return null;

  const arrow = (key: string) => sortKey === key ? (sortDir === 'asc' ? ' \u2191' : ' \u2193') : '';

  const thClass = 'px-3 py-2 text-xs font-medium text-slate-500 uppercase cursor-pointer hover:text-slate-700 select-none whitespace-nowrap border-b border-slate-200 bg-slate-50';

  return (
    <div className="mt-6 bg-white rounded-2xl shadow-sm border border-line">
      <button
        onClick={() => setCollapsed(v => !v)}
        className="w-full px-4 py-3 flex items-center justify-between hover:bg-slate-50 transition"
      >
        <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wider">Statistici</h3>
        <svg
          className={`w-4 h-4 text-slate-400 transition-transform ${collapsed ? '' : 'rotate-180'}`}
          fill="none" stroke="currentColor" viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {!collapsed && (
        <div className="border-t border-slate-200 overflow-x-auto rounded-b-lg">
          <table className="min-w-full divide-y divide-slate-200">
            <thead>
              <tr>
                <th onClick={() => handleSort('name')} className={`${thClass} text-left`}>Persoana{arrow('name')}</th>
                <th onClick={() => handleSort('group')} className={`${thClass} text-left`}>Grupa{arrow('group')}</th>
                <th onClick={() => handleSort('total')} className={`${thClass} text-center`}>Total{arrow('total')}</th>
                <th onClick={() => handleSort('dimineata')} className={`${thClass} text-center`}>Dimineata{arrow('dimineata')}</th>
                <th onClick={() => handleSort('seara')} className={`${thClass} text-center`}>Seara{arrow('seara')}</th>
                <th onClick={() => handleSort('unavail')} className={`${thClass} text-center`} title={`Din ${totalServiceSlots} slujbe posibile`}>
                  Indispon.{arrow('unavail')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {sortedStats.map(row => {
                const unavail = unavailCounts[row.id] || 0;
                return (
                  <tr key={row.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 text-sm font-medium text-slate-900 whitespace-nowrap">{row.name}</td>
                    <td className="px-3 py-2 text-sm text-slate-600 whitespace-nowrap">{row.groupName}</td>
                    <td className={`px-3 py-2 text-sm text-center font-semibold ${row.total === 0 ? 'text-slate-300' : 'text-slate-700'}`}>
                      <Tooltip lines={row.details.total}>{row.total}</Tooltip>
                    </td>
                    <td className={`px-3 py-2 text-sm text-center ${row.dimineata === 0 ? 'text-slate-300' : 'text-slate-700'}`}>
                      <Tooltip lines={row.details.dimineata}>{row.dimineata}</Tooltip>
                    </td>
                    <td className={`px-3 py-2 text-sm text-center ${row.seara === 0 ? 'text-slate-300' : 'text-slate-700'}`}>
                      <Tooltip lines={row.details.seara}>{row.seara}</Tooltip>
                    </td>
                    <td className={`px-3 py-2 text-sm text-center ${unavail > 0 ? 'text-orange-600 font-medium' : 'text-slate-300'}`}>
                      <Tooltip lines={unavailDetails[row.id] || []}>
                        {unavail > 0 ? `${unavail}/${totalServiceSlots}` : '0'}
                      </Tooltip>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
