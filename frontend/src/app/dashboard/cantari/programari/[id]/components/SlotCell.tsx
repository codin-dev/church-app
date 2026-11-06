'use client';

import { useState, useRef, useEffect } from 'react';
import { SingingGroup, SingingGroupSlot, SingingGroupSlotOverride, SingingGroupSlotExtra } from '@/lib/api/singingGroups';

interface SlotCellProps {
  slot: SingingGroupSlot;
  group: SingingGroup | undefined;
  overrides: SingingGroupSlotOverride[];
  extras: SingingGroupSlotExtra[];
  allGroups: SingingGroup[];
  allMembers: { id: number; name: string }[];
  unavailabilitySet: Set<string>;
  isDraft: boolean;
  onChangeGroup: (slotId: number, groupId: number) => void;
  onCreateOverride: (slotId: number, originalMemberId: number, replacementMemberId: number | null) => void;
  onDeleteOverride: (overrideId: number) => void;
  onAddExtra: (slotId: number, memberId: number) => void;
  onDeleteExtra: (extraId: number) => void;
}

export default function SlotCell({
  slot, group, overrides, extras, allGroups, allMembers, unavailabilitySet, isDraft,
  onChangeGroup, onCreateOverride, onDeleteOverride, onAddExtra, onDeleteExtra,
}: SlotCellProps) {
  const [activeMenu, setActiveMenu] = useState<number | null>(null);
  const [showAddPicker, setShowAddPicker] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeMenu === null && !showAddPicker) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setActiveMenu(null);
        setShowAddPicker(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [activeMenu, showAddPicker]);

  if (!group) {
    return (
      <td className="px-4 py-3 text-sm text-slate-400 italic">
        Trupă necunoscută
      </td>
    );
  }

  const slotDate = slot.slot_date.slice(0, 10);

  const isMemberUnavailable = (memberId: number) =>
    unavailabilitySet.has(`${memberId}|${slotDate}|${slot.service_label}`) ||
    unavailabilitySet.has(`${memberId}|${slotDate}`);

  const overrideMap = new Map(overrides.map((o) => [o.original_member_id, o]));
  const usedReplacementIds = new Set(
    overrides.filter(o => o.replacement_member_id).map(o => o.replacement_member_id!)
  );
  const presentMemberIds = new Set([
    ...group.members.map(m => m.member_id),
    ...extras.map(e => e.member_id),
    ...Array.from(usedReplacementIds),
  ]);
  const availableForExtra = allMembers.filter(m => !presentMemberIds.has(m.id));

  return (
    <td className="px-4 py-3 align-top group/cell min-w-[200px]">
      {/* Group header */}
      <div className="mb-2.5 flex items-center gap-2">
        {isDraft ? (
          <select
            value={slot.singing_group_id}
            onChange={(e) => onChangeGroup(slot.id, Number(e.target.value))}
            className="text-[13px] font-semibold text-slate-800 bg-transparent border border-transparent hover:border-slate-300 rounded-md cursor-pointer px-1.5 py-0.5 -ml-1.5 focus:ring-2 focus:ring-brand-300 focus:border-brand-300 transition-colors"
          >
            {allGroups.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        ) : (
          <span className="text-[13px] font-semibold text-slate-800">{group.name}</span>
        )}
      </div>

      {/* Members */}
      <div className="space-y-1" ref={menuRef}>
        {group.members.map((member) => {
          const override = overrideMap.get(member.member_id);
          const isRestricted = member.is_floating && member.service_restriction && member.service_restriction !== slot.service_label;
          const isRemoved = override && !override.replacement_member_id;
          const isReplaced = override && override.replacement_member_id;
          const isUnavailable = isMemberUnavailable(member.member_id);
          const isMenuOpen = activeMenu === member.member_id;

          return (
            <div key={member.member_id} className="relative">
              {/* Member row */}
              <div
                className={`flex items-center gap-1.5 rounded-md px-1.5 py-0.5 -mx-1.5 text-[13px] leading-snug transition-colors ${
                  isDraft ? 'cursor-pointer hover:bg-slate-100' : ''
                } ${isMenuOpen ? 'bg-brand-50 ring-1 ring-brand-200' : ''} ${
                  isUnavailable && !isRemoved && !isReplaced ? 'bg-amber-50/60' : ''
                }`}
                onClick={() => {
                  if (!isDraft) return;
                  setActiveMenu(isMenuOpen ? null : member.member_id);
                  setShowAddPicker(false);
                }}
              >
                {/* Name */}
                <span className={
                  isRemoved
                    ? 'line-through text-red-400'
                    : isReplaced
                      ? 'line-through text-slate-400'
                      : isRestricted
                        ? 'text-slate-300 italic'
                        : isUnavailable
                          ? 'text-amber-700'
                          : 'text-slate-700'
                }>
                  {member.member_name}
                </span>

                {/* Lead badge */}
                {member.voice_type === 'lead' && (
                  <span className={`text-[10px] font-bold px-1 py-px rounded ${
                    isRestricted ? 'bg-brand-50 text-brand-300' : 'bg-brand-100 text-brand-ink'
                  }`}>L</span>
                )}

                {/* Restriction tag */}
                {isRestricted && !override && (
                  <span className="text-[10px] text-orange-500 bg-orange-50 px-1 rounded">
                    {member.service_restriction}
                  </span>
                )}

                {/* Replacement arrow */}
                {isReplaced && (
                  <span className="text-green-700 text-[13px]">
                    → <span className="font-medium">{override.replacement_member_name}</span>
                  </span>
                )}

                {/* Removed tag */}
                {isRemoved && (
                  <span className="text-[10px] text-red-500 bg-red-50 px-1 rounded font-medium">absent</span>
                )}

                {/* Unavailable tag */}
                {isUnavailable && !isRemoved && !isReplaced && (
                  <span className="text-[10px] text-amber-600 bg-amber-50 px-1 rounded font-medium" title="Indisponibil(ă)">
                    indisponibil
                  </span>
                )}

                {/* Undo icon - only on hover in draft, when there's an override */}
                {isDraft && override && !isMenuOpen && (
                  <button
                    onClick={(e) => { e.stopPropagation(); onDeleteOverride(override.id); }}
                    className="ml-auto opacity-0 group-hover/cell:opacity-100 text-slate-300 hover:text-red-500 transition-all p-0.5"
                    title="Anulează modificarea"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </div>

              {/* Action dropdown */}
              {isMenuOpen && (
                <div className="absolute left-0 right-0 z-20 mt-0.5 bg-white rounded-2xl shadow-lg border border-slate-200 overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150">
                  {/* Reset option if there's an override */}
                  {override && (
                    <button
                      className="w-full text-left px-3 py-1.5 text-xs text-brand-ink hover:bg-brand-50 flex items-center gap-2 transition-colors"
                      onClick={(e) => { e.stopPropagation(); onDeleteOverride(override.id); setActiveMenu(null); }}
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
                      </svg>
                      Resetează
                    </button>
                  )}
                  {/* Remove option */}
                  {!isRemoved && (
                    <button
                      className="w-full text-left px-3 py-1.5 text-xs text-red-600 hover:bg-red-50 flex items-center gap-2 transition-colors"
                      onClick={(e) => { e.stopPropagation(); onCreateOverride(slot.id, member.member_id, null); setActiveMenu(null); }}
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 12H6" />
                      </svg>
                      Marchează absent
                    </button>
                  )}
                  {/* Replace with */}
                  <div className="border-t border-slate-100">
                    <div className="px-3 py-1 text-[10px] font-medium text-slate-400 uppercase tracking-wider">
                      Înlocuiește cu
                    </div>
                    <div className="max-h-[140px] overflow-y-auto">
                      {allMembers
                        .filter(m => m.id !== member.member_id && (!usedReplacementIds.has(m.id) || m.id === override?.replacement_member_id))
                        .map(m => (
                          <button
                            key={m.id}
                            className={`w-full text-left px-3 py-1.5 text-xs hover:bg-slate-50 transition-colors ${
                              m.id === override?.replacement_member_id ? 'text-green-700 bg-green-50 font-medium' : 'text-slate-700'
                            }`}
                            onClick={(e) => { e.stopPropagation(); onCreateOverride(slot.id, member.member_id, m.id); setActiveMenu(null); }}
                          >
                            {m.name}
                          </button>
                        ))
                      }
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {/* Extra members */}
        {extras.map((extra) => (
          <div key={`extra-${extra.id}`} className="flex items-center gap-1.5 px-1.5 py-0.5 -mx-1.5 rounded-md text-[13px]">
            <span className="text-purple-700 font-medium flex items-center gap-1">
              <svg className="w-3 h-3 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
              </svg>
              {extra.member_name}
            </span>
            {isDraft && (
              <button
                onClick={() => onDeleteExtra(extra.id)}
                className="ml-auto text-slate-300 hover:text-red-500 transition-colors p-0.5"
                title="Șterge membru suplimentar"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
        ))}

        {/* Add member button - visible on hover in draft mode */}
        {isDraft && availableForExtra.length > 0 && !showAddPicker && (
          <button
            onClick={() => { setShowAddPicker(true); setActiveMenu(null); }}
            className="mt-1 flex items-center gap-1.5 text-[12px] text-slate-400 hover:text-purple-600 opacity-0 group-hover/cell:opacity-100 transition-all duration-200 px-1.5 py-1 -mx-1.5 rounded-md hover:bg-purple-50"
            title="Adaugă persoană suplimentară"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
            </svg>
            Adaugă persoană
          </button>
        )}

        {/* Add member picker */}
        {isDraft && showAddPicker && availableForExtra.length > 0 && (
          <div className="mt-1 bg-white rounded-2xl shadow-lg border border-purple-200 overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150">
            <div className="px-3 py-1.5 text-[10px] font-medium text-purple-500 uppercase tracking-wider bg-purple-50 border-b border-purple-100">
              Adaugă persoană suplimentară
            </div>
            <div className="max-h-[160px] overflow-y-auto">
              {availableForExtra.map(m => (
                <button
                  key={m.id}
                  className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-purple-50 hover:text-purple-700 transition-colors"
                  onClick={() => { onAddExtra(slot.id, m.id); setShowAddPicker(false); }}
                >
                  {m.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </td>
  );
}
