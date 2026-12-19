import type { Point } from './quality';

export type Source = 'local' | 'tomtom' | 'geoapify';
export type Precision = 'house' | 'street' | 'locality';
export type Candidate = Point & { status: 'located'; precision: Precision };
export type SourceResult = {
  source: Source;
  result: Candidate | { status: 'ambiguous' | 'unmatched' | 'failed' | 'unavailable' | 'quota' };
};

export type ComparisonPreview = {
  members: number;
  addresses: number;
  sources: Exclude<Source, 'local'>[];
  externalRequests: number;
};
export type ComparisonItem = {
  id: string;
  name: string | null;
  address: string | null;
  state: 'pending' | 'compared' | 'stale' | 'applied';
  results: SourceResult[] | null;
  manualPin: boolean | null;
  currentLatitude: number | null;
  currentLongitude: number | null;
  version: string | null;
};
export type ComparisonPage = { pending: number; total: number; pageSize: number; items: ComparisonItem[] };

export const comparisonEndpoint = '/community-map/address-quality/comparisons';
export const sourceLabel = { local: 'Index local', tomtom: 'TomTom', geoapify: 'Geoapify' };
export const precisionLabel: Record<Precision, string> = { house: 'Număr stradal', street: 'Stradă', locality: 'Localitate' };
export const resultLabel = {
  ambiguous: 'Rezultate ambigue', unmatched: 'Nicio potrivire', quota: 'Cotă sau limită atinsă',
  failed: 'Rezultat invalid', unavailable: 'Sursa nu a răspuns',
};

export function distance(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h = Math.sin((b.latitude - a.latitude) * rad / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin((b.longitude - a.longitude) * rad / 2) ** 2;
  return Math.round(12_742_000 * Math.asin(Math.sqrt(Math.min(1, h))));
}

export function maximumDifference(results: SourceResult[]) {
  const points = results.flatMap(({ source, result }) => result.status === 'located' ? [{ source, point: result }] : []);
  let max = { meters: 0, names: '' };
  points.forEach((a, index) => {
    for (const b of points.slice(index + 1)) {
      const meters = distance(a.point, b.point);
      if (meters > max.meters) max = { meters, names: `${sourceLabel[a.source]} – ${sourceLabel[b.source]}` };
    }
  });
  return max;
}

export const metersLabel = (meters: number) => new Intl.NumberFormat('ro').format(meters) + ' m';
