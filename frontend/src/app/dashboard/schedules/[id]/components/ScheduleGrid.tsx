'use client';

import { useMemo, useCallback, useState } from 'react';
import { Schedule, ScheduleSlot } from '@/lib/api/schedules';
import { TriangleAlert } from 'lucide-react';
import { formatServiceLabel } from '@/lib/serviceLabel';

const DAY_NAMES_RO: Record<number, string> = {
  0: 'Duminică',
  1: 'Luni',
  2: 'Marți',
  3: 'Miercuri',
  4: 'Joi',
  5: 'Vineri',
  6: 'Sâmbătă',
};

export type PoolMembersMap = Record<string, { id: number; name: string }[]>;

interface ScheduleGridProps {
  schedule: Schedule;
  poolMembers: PoolMembersMap;
  unavailableKeys: Set<string>;
  onSlotChange: (slotId: number, memberId: number | null) => Promise<void>;
}

interface SlotGroup {
  key: string;
  slotDate: string;
  serviceLabel: string;
  dayLabel: string;
  predicaSlots: ScheduleSlot[];   // usually 1
  indemnSlots: ScheduleSlot[];    // 1..N
  rowCount: number;               // max(predicaSlots.length, indemnSlots.length)
}

function isUnavailableForSlot(memberId: number, date: string, serviceLabel: string, keys: Set<string>): boolean {
  // Check whole-day unavailability (key without service label)
  if (keys.has(`${memberId}_${date}`)) return true;
  // Check service-specific unavailability
  if (keys.has(`${memberId}_${date}_${serviceLabel}`)) return true;
  return false;
}

export default function ScheduleGrid({ schedule, poolMembers, unavailableKeys, onSlotChange }: ScheduleGridProps) {
  const [saving, setSaving] = useState<Record<number, boolean>>({});
  const [focusedMemberId, setFocusedMemberId] = useState<number | null>(null);
  const isDraft = schedule.status === 'draft';

  const handleCellClick = useCallback((memberId: number | null | undefined) => {
    if (!memberId) return;
    setFocusedMemberId((prev) => (prev === memberId ? null : memberId));
  }, []);

  const handleChange = useCallback(async (slotId: number, memberId: number | null) => {
    setSaving((prev) => ({ ...prev, [slotId]: true }));
    try {
      await onSlotChange(slotId, memberId);
    } finally {
      setSaving((prev) => ({ ...prev, [slotId]: false }));
    }
  }, [onSlotChange]);

  // IDs for role types
  const { predicaRoleTypeId, indemnRoleTypeId } = useMemo(() => {
    let predicaId: number | null = null;
    let indemnId: number | null = null;
    for (const rt of schedule.config.roleTypes) {
      if (rt.name === 'Predică') predicaId = rt.id;
      if (rt.name === 'Indemn' || rt.name === 'Îndemn') indemnId = rt.id;
    }
    return { predicaRoleTypeId: predicaId, indemnRoleTypeId: indemnId };
  }, [schedule.config.roleTypes]);

  // Detect same-day violations (same person in different services on the same day)
  const sameDayViolations = useMemo(() => {
    if (!schedule.slots) return new Set<number>();
    const violations = new Set<number>();
    const dayMemberSlots = new Map<string, Map<number, number[]>>(); // day -> memberId -> slotIds

    for (const slot of schedule.slots) {
      if (!slot.member_id) continue;
      const day = slot.slot_date.slice(0, 10);

      if (!dayMemberSlots.has(day)) dayMemberSlots.set(day, new Map());
      const memberMap = dayMemberSlots.get(day)!;
      if (!memberMap.has(slot.member_id)) memberMap.set(slot.member_id, []);
      memberMap.get(slot.member_id)!.push(slot.id);
    }

    for (const [day, memberMap] of dayMemberSlots) {
      for (const [memberId, slotIds] of memberMap) {
        // If they appear in more than 1 slot on the same day, check if it's different services
        if (slotIds.length > 1) {
          const serviceLabels = new Set(
            schedule.slots
              .filter(s => slotIds.includes(s.id))
              .map(s => s.service_label)
          );

          if (serviceLabels.size > 1) {
            slotIds.forEach(id => violations.add(id));
          }
        }
      }
    }
    return violations;
  }, [schedule]);

  const sameServiceDuplicates = useMemo(() => {
    if (!schedule.slots) return new Set<number>();
    const duplicates = new Set<number>();
    const grouped = new Map<string, ScheduleSlot[]>();
    for (const slot of schedule.slots) {
      if (!slot.member_id) continue;
      const key = `${slot.slot_date.slice(0, 10)}_${slot.service_label}`;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(slot);
    }
    for (const [, slots] of grouped) {
      const seen = new Map<number, number[]>();
      for (const slot of slots) {
        if (!slot.member_id) continue;
        if (!seen.has(slot.member_id)) seen.set(slot.member_id, []);
        seen.get(slot.member_id)!.push(slot.id);
      }
      for (const [, slotIds] of seen) {
        if (slotIds.length > 1) slotIds.forEach((id) => duplicates.add(id));
      }
    }
    return duplicates;
  }, [schedule.slots]);

  const hasUnavailableSlots = useMemo(() => {
    if (!schedule.slots || unavailableKeys.size === 0) return false;
    return schedule.slots.some(s => s.member_id && isUnavailableForSlot(s.member_id, s.slot_date.slice(0, 10), s.service_label, unavailableKeys));
  }, [schedule.slots, unavailableKeys]);

  // Build grouped structure
  const groups: SlotGroup[] = useMemo(() => {
    if (!schedule.slots) return [];

    const groupMap = new Map<string, SlotGroup>();

    for (const slot of schedule.slots) {
      const dateStr = slot.slot_date.slice(0, 10);
      const key = `${dateStr}_${slot.service_label}`;

      if (!groupMap.has(key)) {
        const date = new Date(dateStr + 'T12:00:00');
        const dayName = DAY_NAMES_RO[date.getDay()] || '';
        const dayNum = date.getDate();
        const month = date.toLocaleDateString('ro-RO', { month: 'short' });
        groupMap.set(key, {
          key,
          slotDate: dateStr,
          serviceLabel: slot.service_label,
          dayLabel: `${dayName}, ${dayNum} ${month}`,
          predicaSlots: [],
          indemnSlots: [],
          rowCount: 0,
        });
      }

      const group = groupMap.get(key)!;
      const isIndemn = slot.role_type_id === indemnRoleTypeId ||
        slot.role_type_name === 'Indemn' || slot.role_type_name === 'Îndemn';
      const isPredica = slot.role_type_id === predicaRoleTypeId ||
        slot.role_type_name === 'Predică';

      if (isPredica) {
        group.predicaSlots.push(slot);
      } else if (isIndemn) {
        group.indemnSlots.push(slot);
      } else {
        // Unknown role type: treat as indemn
        group.indemnSlots.push(slot);
      }
    }

    // Sort slots within each group by slot_order
    for (const group of groupMap.values()) {
      group.predicaSlots.sort((a, b) => a.slot_order - b.slot_order);
      group.indemnSlots.sort((a, b) => a.slot_order - b.slot_order);
      group.rowCount = Math.max(group.predicaSlots.length, group.indemnSlots.length, 1);
    }

    // Sort groups by date then service
    return [...groupMap.values()].sort((a, b) => {
      const dc = a.slotDate.localeCompare(b.slotDate);
      if (dc !== 0) return dc;
      return a.serviceLabel.localeCompare(b.serviceLabel);
    });
  }, [schedule.slots, predicaRoleTypeId, indemnRoleTypeId]);

  const renderSlotCell = useCallback((
    slot: ScheduleSlot | undefined,
    colType: 'predica' | 'indemn',
    rowIndexInGroup: number,
  ) => {
    const isPredica = colType === 'predica';
    const baseClass = 'px-3 py-2 text-sm transition-all duration-150 border-b border-slate-100 whitespace-nowrap';

    if (!slot) {
      // Empty placeholder cell
      const dimmed = focusedMemberId !== null;
      return (
        <td
          className={`${baseClass} ${isPredica ? 'bg-indigo-50/20' : ''} ${dimmed ? 'opacity-20' : 'text-slate-300'}`}
        >
          —
        </td>
      );
    }

    const isDuplicate = sameServiceDuplicates.has(slot.id);
    const isSameDay = sameDayViolations.has(slot.id);
    const isSaving = saving[slot.id];
    const isFocused = focusedMemberId !== null && slot.member_id === focusedMemberId;
    const isDimmed = focusedMemberId !== null && slot.member_id !== focusedMemberId;

    let cellClass = `${baseClass} cursor-pointer select-none`;
    if (isDuplicate) cellClass += ' ring-1 ring-red-400 ring-inset bg-red-50';
    else if (isSameDay) cellClass += ' ring-1 ring-amber-400 ring-inset bg-amber-50';
    else if (isFocused) cellClass += ' bg-brand-100 ring-2 ring-brand-300 ring-inset';
    else if (isPredica) cellClass += ' bg-indigo-50/40';

    if (isDimmed) cellClass += ' opacity-25';

    const slotDate = slot.slot_date.slice(0, 10);
    const isUnavailable = slot.member_id ? isUnavailableForSlot(slot.member_id, slotDate, slot.service_label, unavailableKeys) : false;

    if (isDraft) {
      const roleTypeId = slot.role_type_id;
      const members = poolMembers[String(roleTypeId)] || [];
      return (
        <td
          key={slot.id}
          className={cellClass}
          onClick={(e) => { e.stopPropagation(); handleCellClick(slot.member_id); }}
        >
          <div className="relative">
            <select
              value={slot.member_id ?? ''}
              onChange={(e) => {
                const val = e.target.value;
                handleChange(slot.id, val ? parseInt(val) : null);
              }}
              disabled={isSaving}
              onClick={(e) => e.stopPropagation()}
              className={`w-full text-sm border rounded-xl px-2 py-1.5 focus:outline-none focus:ring-2 focus:border-focus focus:ring-focus/20 ${
                isUnavailable ? 'border-orange-400 bg-orange-50'
                : isDuplicate ? 'border-red-400 bg-red-50'
                : isSameDay ? 'border-amber-400 bg-amber-50'
                  : isFocused ? 'border-brand-300 bg-brand-50'
                    : 'border-slate-300 bg-white'
                } ${isSaving ? 'opacity-50' : ''}`}
            >
              <option value="">—</option>
              {members.map((m) => {
                const mUnavail = isUnavailableForSlot(m.id, slotDate, slot.service_label, unavailableKeys);
                return (
                  <option key={m.id} value={m.id}>
                    {m.name}{mUnavail && <TriangleAlert className="inline h-3.5 w-3.5 ml-1 -mt-0.5 text-amber-600" aria-label="Indisponibil" />}
                  </option>
                );
              })}
            </select>
            {isSaving && (
              <div className="absolute inset-y-0 right-6 flex items-center">
                <div className="animate-spin h-3 w-3 border-2 border-brand border-t-transparent rounded-full" />
              </div>
            )}
          </div>
          {isUnavailable && <span className="text-xs text-orange-600 mt-0.5 block">Indisponibil</span>}
          {isDuplicate && !isUnavailable && <span className="text-xs text-red-600 mt-0.5 block">Duplicat slujbă</span>}
          {isSameDay && !isDuplicate && !isUnavailable && <span className="text-xs text-amber-600 mt-0.5 block">Duplicat zi</span>}
        </td>
      );
    }

    return (
      <td
        key={slot.id}
        className={cellClass}
        onClick={(e) => { e.stopPropagation(); handleCellClick(slot.member_id); }}
      >
        <span className={
          isUnavailable ? 'text-orange-700 font-medium' :
          isDuplicate ? 'text-red-700 font-medium' :
            isSameDay ? 'text-amber-700 font-medium' :
              isFocused ? 'text-brand-ink font-semibold' :
                'text-slate-900'
        }>
          {slot.member_name || '—'}
        </span>
        {isUnavailable && <span className="text-xs text-orange-600 mt-0.5 block">Indisponibil</span>}
        {isDuplicate && !isUnavailable && <span className="text-xs text-red-600 mt-0.5 block">Duplicat slujbă</span>}
        {isSameDay && !isDuplicate && !isUnavailable && <span className="text-xs text-amber-600 mt-0.5 block">Duplicat zi</span>}
      </td>
    );
  }, [focusedMemberId, sameServiceDuplicates, sameDayViolations, saving, isDraft, poolMembers, unavailableKeys, handleCellClick, handleChange, schedule.slots]);

  if (groups.length === 0) {
    return (
      <div className="bg-white rounded-2xl shadow-sm p-12 text-center border border-line">
        <h3 className="text-xl font-semibold text-slate-900 mb-2">Niciun slot generat</h3>
        <p className="text-slate-600">Programarea nu conține încă sloturi.</p>
      </div>
    );
  }

  // Compute week number for each group to insert separators between weeks
  const weekOfGroup = useMemo(() => {
    return groups.map((g) => {
      const d = new Date(g.slotDate + 'T12:00:00');
      // ISO week: week starts Monday
      const jan4 = new Date(d.getFullYear(), 0, 4);
      const dayOfYear = Math.floor((d.getTime() - new Date(d.getFullYear(), 0, 1).getTime()) / 86400000) + 1;
      const weekDay = (d.getDay() + 6) % 7; // Mon=0
      return Math.floor((dayOfYear - weekDay + 10) / 7);
    });
  }, [groups]);

  return (
    <>
      <div
        className="bg-white rounded-2xl shadow-sm overflow-hidden w-fit max-w-full border border-line"
        onClick={() => setFocusedMemberId(null)}
      >
        <div className="overflow-x-auto">
          <table className="border-collapse w-auto max-w-full">
            <thead>
              <tr className="border-b-2 border-slate-200">
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap bg-slate-50 border-r border-slate-200">
                  Data
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider whitespace-nowrap bg-indigo-50 text-indigo-700 border-r border-indigo-100">
                  Predică
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider whitespace-nowrap bg-amber-50 text-amber-700">
                  Îndemn
                </th>
              </tr>
            </thead>
            <tbody>
              {groups.map((group, groupIdx) => {
                const isLastGroup = groupIdx === groups.length - 1;
                const isNewWeek = groupIdx > 0 && weekOfGroup[groupIdx] !== weekOfGroup[groupIdx - 1];
                const rows: React.ReactNode[] = [];

                // Week separator row
                if (isNewWeek) {
                  rows.push(
                    <tr key={`week-sep-${groupIdx}`}>
                      <td colSpan={3} className="h-3 bg-slate-100 border-y border-slate-200" />
                    </tr>
                  );
                }

                for (let rowIdx = 0; rowIdx < group.rowCount; rowIdx++) {
                  const predicaSlot = group.predicaSlots[rowIdx];
                  const indemnSlot = group.indemnSlots[rowIdx];
                  const isFirstRow = rowIdx === 0;
                  const isLastRow = rowIdx === group.rowCount - 1;

                  rows.push(
                    <tr key={`${group.key}_${rowIdx}`} className="bg-white hover:bg-brand-50/20 transition-colors">
                      {/* Date cell — only on first row, rowSpan covers all rows in group */}
                      {isFirstRow && (
                        <td
                          rowSpan={group.rowCount}
                          className={`px-4 py-0 align-top border-r border-slate-200 w-[160px] ${isLastGroup && isLastRow ? '' : 'border-b border-b-slate-200'}`}
                          style={{ verticalAlign: 'middle' }}
                        >
                          <div className="py-2">
                            <div className="text-xs font-bold text-slate-800 whitespace-nowrap">{group.dayLabel}</div>
                            <div className={`text-xs mt-0.5 font-medium whitespace-nowrap px-1.5 py-0.5 rounded inline-block ${group.serviceLabel === 'Dimineata' || group.serviceLabel === 'Dimineață'
                              ? 'bg-sky-100 text-sky-700'
                              : 'bg-violet-100 text-violet-700'
                              }`}>
                              {formatServiceLabel(group.serviceLabel)}
                            </div>
                          </div>
                        </td>
                      )}

                      {/* Predică cell — rowSpan covers all rows (it's always 1 person) */}
                      {isFirstRow && (
                        <td
                          rowSpan={group.rowCount}
                          className={`px-0 py-0 border-r border-indigo-100 align-middle w-[180px] ${!isLastGroup ? 'border-b border-b-slate-200' : ''}`}
                        >
                          {renderSlotCell(predicaSlot, 'predica', rowIdx)}
                        </td>
                      )}

                      {/* Îndemn cell — one per row */}
                      <td className={`px-0 py-0 ${isLastRow && !isLastGroup ? 'border-b border-b-slate-200' : ''}`}>
                        {renderSlotCell(indemnSlot, 'indemn', rowIdx)}
                      </td>
                    </tr>
                  );
                }

                return rows;
              })}
            </tbody>
          </table>
        </div>
      </div>

      {(sameServiceDuplicates.size > 0 || sameDayViolations.size > 0 || hasUnavailableSlots) && (
        <div className="mt-4 flex flex-col gap-2 border-t pt-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Avertismente Programare:</p>
          <div className="flex flex-wrap gap-4 text-xs text-slate-500">
            {hasUnavailableSlots && (
              <div className="flex items-center gap-1.5 font-medium text-orange-700">
                <span className="inline-block w-3 h-3 rounded border border-orange-400 bg-orange-50" />
                <span>Portocaliu: Persoană indisponibilă la această dată</span>
              </div>
            )}
            {sameServiceDuplicates.size > 0 && (
              <div className="flex items-center gap-1.5 font-medium text-red-700">
                <span className="inline-block w-3 h-3 rounded border border-red-400 bg-red-50" />
                <span>Roșu: Aceeași persoană de 2+ ori la ACEEAȘI SLUJBĂ (Eroare)</span>
              </div>
            )}
            {sameDayViolations.size > 0 && (
              <div className="flex items-center gap-1.5 font-medium text-amber-700">
                <span className="inline-block w-3 h-3 rounded border border-amber-400 bg-amber-50" />
                <span>Galben: Aceeași persoană în SLUJBE DIFERITE în aceeași zi</span>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
