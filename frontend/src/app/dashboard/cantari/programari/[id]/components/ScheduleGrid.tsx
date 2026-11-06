'use client';

import { useMemo } from 'react';
import { SingingGroup, SingingGroupSlot, SingingGroupSlotOverride, SingingGroupSlotExtra } from '@/lib/api/singingGroups';
import { MemberUnavailability } from '@/lib/api/schedules';
import SlotCell from './SlotCell';
import { formatServiceLabel } from '@/lib/serviceLabel';

interface ScheduleGridProps {
  slots: SingingGroupSlot[];
  overrides: SingingGroupSlotOverride[];
  extras: SingingGroupSlotExtra[];
  groups: SingingGroup[];
  allMembers: { id: number; name: string }[];
  unavailabilities: MemberUnavailability[];
  isDraft: boolean;
  onChangeGroup: (slotId: number, groupId: number) => void;
  onCreateOverride: (slotId: number, originalMemberId: number, replacementMemberId: number | null) => void;
  onDeleteOverride: (overrideId: number) => void;
  onAddExtra: (slotId: number, memberId: number) => void;
  onDeleteExtra: (extraId: number) => void;
}

const DAY_NAMES_RO: Record<number, string> = {
  0: 'Duminică', 1: 'Luni', 2: 'Marți', 3: 'Miercuri', 4: 'Joi', 5: 'Vineri', 6: 'Sâmbătă',
};

export default function ScheduleGrid({
  slots, overrides, extras, groups, allMembers, unavailabilities, isDraft,
  onChangeGroup, onCreateOverride, onDeleteOverride, onAddExtra, onDeleteExtra,
}: ScheduleGridProps) {
  const dates = useMemo(() => [...new Set(slots.map((s) => s.slot_date))].sort(), [slots]);
  const services = useMemo(() => [...new Set(slots.map((s) => s.service_label))], [slots]);

  const slotMap = useMemo(() => {
    const map = new Map<string, SingingGroupSlot>();
    for (const slot of slots) map.set(`${slot.slot_date}|${slot.service_label}`, slot);
    return map;
  }, [slots]);

  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);

  const overridesBySlot = useMemo(() => {
    const map = new Map<number, SingingGroupSlotOverride[]>();
    for (const o of overrides) {
      if (!map.has(o.slot_id)) map.set(o.slot_id, []);
      map.get(o.slot_id)!.push(o);
    }
    return map;
  }, [overrides]);

  const extrasBySlot = useMemo(() => {
    const map = new Map<number, SingingGroupSlotExtra[]>();
    for (const e of extras) {
      if (!map.has(e.slot_id)) map.set(e.slot_id, []);
      map.get(e.slot_id)!.push(e);
    }
    return map;
  }, [extras]);

  // Build unavailability lookup: "memberId|date|service" → true, "memberId|date" → true (full day)
  const unavailabilitySet = useMemo(() => {
    const set = new Set<string>();
    for (const u of unavailabilities) {
      const date = u.unavailable_date.slice(0, 10);
      if (u.service_label) {
        set.add(`${u.member_id}|${date}|${u.service_label}`);
      } else {
        // null service_label = full day
        set.add(`${u.member_id}|${date}`);
      }
    }
    return set;
  }, [unavailabilities]);

  // Alternating date shading
  const shadedDates = useMemo(() => new Set(dates.filter((_, i) => i % 2 === 1)), [dates]);

  const formatDate = (dateStr: string) => {
    const raw = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr;
    const d = new Date(raw + 'T12:00:00');
    const dayName = DAY_NAMES_RO[d.getDay()] || '';
    const num = d.getDate();
    const month = d.toLocaleDateString('ro-RO', { month: 'short' });
    return { dayName, dateLabel: `${num} ${month}` };
  };

  if (slots.length === 0) {
    return (
      <div className="text-center py-16">
        <div className="text-slate-400 mb-2">
          <svg className="w-12 h-12 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
        </div>
        <p className="text-slate-500 font-medium">Niciun slot generat</p>
        <p className="text-slate-400 text-sm mt-1">Regenerați programarea pentru a crea sloturi.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b-2 border-slate-200">
            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider bg-slate-50 border-r border-slate-200 w-[140px]">
              Data
            </th>
            {services.map((svc) => {
              const isMorning = svc === 'Dimineata' || svc === 'Dimineață';
              return (
                <th
                  key={svc}
                  className={`px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider ${
                    isMorning
                      ? 'bg-sky-50 text-sky-700 border-r border-sky-100'
                      : 'bg-violet-50 text-violet-700'
                  }`}
                >
                  {formatServiceLabel(svc)}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {dates.map((date) => {
            const { dayName, dateLabel } = formatDate(date);
            const isShaded = shadedDates.has(date);

            return (
              <tr
                key={date}
                className={`border-b border-slate-200 transition-colors ${isShaded ? 'bg-slate-50/60' : 'bg-white'}`}
              >
                {/* Date cell */}
                <td className="px-4 py-3 border-r border-slate-200 align-top">
                  <div className="text-xs font-bold text-slate-800 whitespace-nowrap">{dayName}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{dateLabel}</div>
                </td>

                {/* Service cells */}
                {services.map((svc) => {
                  const slot = slotMap.get(`${date}|${svc}`);
                  if (!slot) {
                    return (
                      <td key={svc} className="px-4 py-3 text-sm text-slate-300 align-top">—</td>
                    );
                  }
                  return (
                    <SlotCell
                      key={svc}
                      slot={slot}
                      group={groupMap.get(slot.singing_group_id)}
                      overrides={overridesBySlot.get(slot.id) || []}
                      extras={extrasBySlot.get(slot.id) || []}
                      allGroups={groups}
                      allMembers={allMembers}
                      unavailabilitySet={unavailabilitySet}
                      isDraft={isDraft}
                      onChangeGroup={onChangeGroup}
                      onCreateOverride={onCreateOverride}
                      onDeleteOverride={onDeleteOverride}
                      onAddExtra={onAddExtra}
                      onDeleteExtra={onDeleteExtra}
                    />
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
