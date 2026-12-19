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

export interface MapCoordinates {
  latitude: number;
  longitude: number;
}

export const NEARBY_RADII = [500, 1000, 2000, 5000, 10000, 20000, 50000] as const;
export const CHURCH_MAP_LOCATION_KEY = 'church_map_location';
