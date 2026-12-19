export interface MapFilters {
  minAge?: number;
  maxAge?: number;
  gender?: 'F' | 'M';
  membership?: 'registered' | 'adherent';
  locality?: string;
  tagId?: number;
}

export interface FilterOptions {
  localities: string[];
  tags: { id: number; name: string }[];
}

export const emptyFilters: MapFilters = {};

export function countFilters(filters: MapFilters) {
  return Number(filters.minAge !== undefined || filters.maxAge !== undefined)
    + Number(!!filters.gender) + Number(!!filters.membership)
    + Number(!!filters.locality) + Number(!!filters.tagId);
}
