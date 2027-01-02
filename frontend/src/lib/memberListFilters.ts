export type MemberTypeFilter = 'all' | 'members' | 'relatives';
export type MemberGenderFilter = 'all' | 'M' | 'F';
export type MemberStatusFilter = 'active' | 'transfer' | 'excluded' | 'deceased' | 'manual' | 'inactive' | 'all';

export interface MemberFilters {
  type: MemberTypeFilter;
  gender: MemberGenderFilter;
  status: MemberStatusFilter;
  /** Members having any of these tags; empty = no tag filter */
  tagIds: number[];
}

export const DEFAULT_MEMBER_FILTERS: MemberFilters = { type: 'members', gender: 'all', status: 'active', tagIds: [] };

const MEMBER_TYPES: MemberTypeFilter[] = ['all', 'members', 'relatives'];
const MEMBER_STATUSES: MemberStatusFilter[] = ['active', 'inactive', 'transfer', 'excluded', 'deceased', 'manual', 'all'];

/** Only accept non-personal, known filter values from a dashboard link. */
export function memberFiltersFromQuery(params: Pick<URLSearchParams, 'get'>): MemberFilters {
  const type = params.get('type') as MemberTypeFilter;
  const status = params.get('status') as MemberStatusFilter;
  return {
    ...DEFAULT_MEMBER_FILTERS,
    type: MEMBER_TYPES.includes(type) ? type : DEFAULT_MEMBER_FILTERS.type,
    status: MEMBER_STATUSES.includes(status) ? status : DEFAULT_MEMBER_FILTERS.status,
  };
}
