export interface Address {
  city: string;
  street: string;
  number: string;
}

export type Match = {
  status: 'located';
  latitude: number;
  longitude: number;
  source?: 'local' | 'tomtom' | 'geoapify';
  precision: 'house' | 'street' | 'locality';
} | { status: 'ambiguous' | 'unmatched' | 'failed' | 'retry' };
