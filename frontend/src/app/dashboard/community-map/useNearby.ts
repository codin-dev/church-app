import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { Point } from './address-quality/quality';
import type { Directory } from './useLiveMap';

export const nearbyRadii = [500, 1000, 2000, 5000, 10000, 20000, 50000];

export interface NearbyQuery {
  memberId?: number;
  radius: number;
}

export function distanceRings(query: NearbyQuery) {
  if (query.memberId !== undefined) return [query.radius];
  return nearbyRadii.filter(radius => radius <= query.radius && (radius >= 5000 || radius === query.radius));
}

export interface NearbyMember extends Point {
  id: number;
  fullName: string;
  meters: number;
}

export interface NearbyResult {
  origin: (Point & { name: string | null }) | null;
  members: NearbyMember[];
  excluded: number;
}

const kmFormatter = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 2 });

export function formatDistance(meters: number) {
  return meters < 1000 ? `${Math.round(meters)} m` : `${kmFormatter.format(meters / 1000)} km`;
}

export function useNearby(query: NearbyQuery | null, directory: Directory | null) {
  const [request, setRequest] = useState<{ query: NearbyQuery; directory: Directory; data?: NearbyResult; error?: string }>();

  useEffect(() => {
    if (!query || !directory) return;
    const controller = new AbortController();
    const { signal } = controller;
    api.post<NearbyResult>('/community-map/nearby', query, true, AbortSignal.any([signal, AbortSignal.timeout(10000)]))
      .then(({ data }) => {
        if (!data) throw new Error('Distanțele nu au putut fi încărcate.');
        if (!signal.aborted) setRequest({ query, directory, data });
      })
      .catch(error => {
        if (!signal.aborted) setRequest({ query, directory, error: error instanceof Error && error.name === 'Error'
          ? error.message : 'Distanțele nu au putut fi încărcate.' });
      });
    return () => controller.abort();
  }, [query, directory]);

  return request?.query === query && request.directory === directory ? request : undefined;
}
