'use client';

import ListToolbar, { ListFilterSelect } from '@/components/ui/ListToolbar';

export type MemberTypeFilter = 'all' | 'members' | 'relatives';
export type MemberGenderFilter = 'all' | 'M' | 'F';
export type MemberStatusFilter = 'active' | 'transfer' | 'excluded' | 'deceased' | 'manual' | 'all';

export interface MemberFilters {
  type: MemberTypeFilter;
  gender: MemberGenderFilter;
  status: MemberStatusFilter;
}

export const DEFAULT_MEMBER_FILTERS: MemberFilters = { type: 'members', gender: 'all', status: 'active' };

interface MembersFiltersProps {
  search: string;
  onSearchChange: (value: string) => void;
  filters: MemberFilters;
  onFiltersChange: (filters: MemberFilters) => void;
  onReset: () => void;
}

/** Search + filters for the members list. */
export default function MembersFilters({ search, onSearchChange, filters, onFiltersChange, onReset }: MembersFiltersProps) {
  const changedCount = (Object.keys(DEFAULT_MEMBER_FILTERS) as (keyof MemberFilters)[])
    .filter((key) => filters[key] !== DEFAULT_MEMBER_FILTERS[key]).length;

  return (
    <ListToolbar
      search={search}
      onSearchChange={onSearchChange}
      searchPlaceholder="Caută membru"
      searchLabel="Caută membru"
      activeFilters={changedCount}
      onReset={onReset}
    >
      <ListFilterSelect
        id="members-filterType"
        label="Tip membru"
        value={filters.type}
        onChange={(v) => onFiltersChange({ ...filters, type: v as MemberTypeFilter })}
      >
        <option value="members">Doar membri înregistrați</option>
        <option value="relatives">Doar aparținători</option>
        <option value="all">Toți</option>
      </ListFilterSelect>

      <ListFilterSelect
        id="members-filterGender"
        label="Gen"
        value={filters.gender}
        onChange={(v) => onFiltersChange({ ...filters, gender: v as MemberGenderFilter })}
      >
        <option value="all">Toate</option>
        <option value="M">Bărbați</option>
        <option value="F">Femei</option>
      </ListFilterSelect>

      <ListFilterSelect
        id="members-filterStatus"
        label="Status membru"
        value={filters.status}
        onChange={(v) => onFiltersChange({ ...filters, status: v as MemberStatusFilter })}
      >
        <option value="active">Activi</option>
        <optgroup label="Inactivi">
          <option value="transfer">Transferați</option>
          <option value="excluded">Excluși</option>
          <option value="deceased">Decedați</option>
          <option value="manual">Inactivi (manual)</option>
        </optgroup>
        <option value="all">Toți (activi și inactivi)</option>
      </ListFilterSelect>
    </ListToolbar>
  );
}
