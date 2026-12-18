'use client';

import { useState, useMemo } from 'react';
import { MemberWithMinistryRole } from '@/lib/api/ministryRoles';
import { RoleTypeConfig } from './StepRoleTypes';
import { normalizeForSearch } from '@/lib/stringUtils';

// ─── Types ───────────────────────────────────────────────────────────────────

export type PersonPool = Record<string, number[]>;

interface MemberOption {
  id: number;
  full_name: string;
  hasRole: boolean;
}

// ─── Step 3: Person Selection ────────────────────────────────────────────────

interface StepPersonSelectionProps {
  roleTypes: RoleTypeConfig[];
  personPool: PersonPool;
  setPersonPool: (v: PersonPool) => void;
  membersByRole: Record<number, MemberWithMinistryRole[]>;
  allMembers: MemberWithMinistryRole[];
  loadingMembers: boolean;
}

export default function StepPersonSelection({
  roleTypes,
  personPool,
  setPersonPool,
  membersByRole,
  allMembers,
  loadingMembers,
}: StepPersonSelectionProps) {
  const [searchTerms, setSearchTerms] = useState<Record<number, string>>({});

  const toggleMember = (roleTypeId: number, memberId: number) => {
    const key = String(roleTypeId);
    const current = personPool[key] || [];
    const newPool = current.includes(memberId)
      ? current.filter((id) => id !== memberId)
      : [...current, memberId];
    setPersonPool({ ...personPool, [key]: newPool });
  };

  // Build a unified member list per role type:
  // - Role members first (marked with hasRole=true)
  // - Then remaining male members from allMembers
  const memberOptions = useMemo(() => {
    const result: Record<number, MemberOption[]> = {};
    for (const rt of roleTypes) {
      if (rt.countPerService <= 0) continue;
      const roleMembers = membersByRole[rt.id] || [];
      const roleMemberIds = new Set(roleMembers.map((m) => m.id));

      const options: MemberOption[] = [
        ...roleMembers.map((m) => ({ id: m.id, full_name: m.full_name, hasRole: true })),
        ...allMembers
          .filter((m) => !roleMemberIds.has(m.id))
          .map((m) => ({ id: m.id, full_name: m.full_name, hasRole: false })),
      ];
      result[rt.id] = options;
    }
    return result;
  }, [roleTypes, membersByRole, allMembers]);

  if (loadingMembers) {
    return (
      <div className="flex items-center justify-center h-40">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold text-slate-900">Selectare persoane</h2>
      <p className="text-sm text-slate-600">
        Persoanele cu rolul potrivit sunt preselectate. Poți adăuga sau scoate oricine.
      </p>

      {roleTypes
        .filter((rt) => rt.countPerService > 0)
        .map((rt) => {
          const key = String(rt.id);
          const selected = personPool[key] || [];
          const search = normalizeForSearch(searchTerms[rt.id] || '');
          const options = memberOptions[rt.id] || [];

          const filteredOptions = search
            ? options.filter((m) => normalizeForSearch(m.full_name).includes(search))
            : options;

          return (
            <div key={rt.id} className="bg-slate-50 p-4 rounded-lg">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-slate-800">{rt.name}</h3>
                <span className="text-sm text-slate-500">
                  {selected.length} selectați
                </span>
              </div>

              {/* Selected tags */}
              {selected.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-3">
                  {selected.map((memberId) => {
                    const member = options.find((m) => m.id === memberId);
                    return (
                      <span
                        key={memberId}
                        className="inline-flex items-center gap-1 px-3 py-1 bg-brand-100 text-brand-ink rounded-full text-sm"
                      >
                        {member?.full_name || `#${memberId}`}
                        <button
                          type="button"
                          onClick={() => toggleMember(rt.id, memberId)}
                          className="text-brand-ink hover:text-brand-deep font-bold"
                        >
                          &times;
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              {/* Search */}
              <input
                type="text"
                value={searchTerms[rt.id] || ''}
                onChange={(e) =>
                  setSearchTerms({ ...searchTerms, [rt.id]: e.target.value })
                }
                placeholder="Caută membru..."
                className="w-full px-3 py-1.5 border border-slate-300 rounded-xl text-sm mb-2 focus:ring-2 focus:border-focus focus:ring-focus/20 focus:outline-none"
              />

              {/* Member list */}
              <div className="max-h-56 overflow-y-auto space-y-0.5">
                {filteredOptions.map((member) => {
                  const isSelected = selected.includes(member.id);
                  return (
                    <label
                      key={member.id}
                      className={`flex min-h-11 items-center gap-2 px-2 py-1.5 rounded cursor-pointer hover:bg-slate-100 ${isSelected ? 'choice-selected' : ''
                        }`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleMember(rt.id, member.id)}
                        className="w-4 h-4 text-brand-ink rounded focus:ring-focus"
                      />
                      <span className="text-sm text-slate-800">
                        {member.full_name}
                      </span>
                      {member.hasRole && (
                        <span className="text-xs text-green-600 bg-green-50 px-1.5 py-0.5 rounded">
                          {rt.name}
                        </span>
                      )}
                    </label>
                  );
                })}
                {filteredOptions.length === 0 && (
                  <p className="text-sm text-slate-400 py-2">Niciun rezultat</p>
                )}
              </div>
            </div>
          );
        })}
    </div>
  );
}
