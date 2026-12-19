export interface CommunityMapFilters {
  minAge?: number;
  maxAge?: number;
  gender?: 'F' | 'M';
  membership?: 'registered' | 'adherent';
  locality?: string;
  tagId?: number;
}
