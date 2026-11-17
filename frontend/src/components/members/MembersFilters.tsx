'use client';

import ListToolbar, { ListFilterSelect } from '@/components/ui/ListToolbar';
import TagFilter from './tags/TagFilter';

export type MemberTypeFilter = 'all' | 'members' | 'relatives';
export type MemberGenderFilter = 'all' | 'M' | 'F';
export type MemberStatusFilter = 'active' | 'transfer' | 'excluded' | 'deceased' | 'manual' | 'all';

export interface MemberFilters {
  type: MemberTypeFilter;
  gender: MemberGenderFilter;
  status: MemberStatusFilter;
  /** Members having any of these tags; empty = no tag filter */
  tagIds: number[];
}

export const DEFAULT_MEMBER_FILTERS: MemberFilters = { type: 'members', gender: 'all', status: 'active', tagIds: [] };

interface MembersFiltersProps {
  search: string;
  onSearchChange: (value: string) => void;
  filters: MemberFilters;
  onFiltersChange: (filters: MemberFilters) => void;
  onReset: () => void;
}

/** Search + filters for the members list. */
export default function MembersFilters({ search, onSearchChange, filters, onFiltersChange, onReset }: MembersFiltersProps) {
  const changedCount = (['type', 'gender', 'status'] as const)
    .filter((key) => filters[key] !== DEFAULT_MEMBER_FILTERS[key]).length + (filters.tagIds.length > 0 ? 1 : 0);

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

      <TagFilter id="members-filterTags" value={filters.tagIds} onChange={(tagIds) => onFiltersChange({ ...filters, tagIds })} />
    </ListToolbar>
  );
}
