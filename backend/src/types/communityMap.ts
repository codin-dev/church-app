export interface CommunityMapFilters {
  minAge?: number;
  maxAge?: number;
  gender?: 'F' | 'M';
  membership?: 'registered' | 'adherent';
  locality?: string;
  tagId?: number;
}

export interface DensityCell {
  x: number;
  y: number;
}

export const DENSITY_SCALE = 200;
