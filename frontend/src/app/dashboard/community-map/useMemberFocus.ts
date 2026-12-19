import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { exactPoint, type AddressRow, type Point } from './address-quality/quality';
import type { Directory } from './useLiveMap';

export interface MapMember extends AddressRow {
  phone_number: string | null;
  email: string | null;
  churchDistanceMeters?: number | null;
  beyondChurchRadius?: boolean;
}

export type FocusTarget = Point & { kind: 'exact' | 'street' | 'locality'; pointId?: number };

export function useMemberFocus(id: number | null, directory: Directory | null) {
  const [request, setRequest] = useState<{ id: number; directory: Directory; member?: MapMember }>();

  useEffect(() => {
    if (!id || !directory) return;
    const controller = new AbortController();
    const { signal } = controller;
    api.get<MapMember>('/community-map/members/' + id, AbortSignal.any([signal, AbortSignal.timeout(10000)]))
      .then(({ data }) => { if (!signal.aborted) setRequest({ id, directory, member: data }); })
      .catch(() => { if (!signal.aborted) setRequest({ id, directory }); });
    return () => controller.abort();
  }, [id, directory]);

  // A new directory snapshot may have invalidated this member's location.
  const current = request?.id === id && request.directory === directory ? request : undefined;
  const member = current?.member;
  const exact = member && exactPoint(member);
  const point = exact ? directory?.points.find(item =>
    item.latitude === exact.latitude && item.longitude === exact.longitude) : undefined;
  let target: FocusTarget | undefined;
  if (point) {
    target = { latitude: point.latitude, longitude: point.longitude, kind: 'exact', pointId: point.id };
  } else if (member && (member.category === 'street' || member.category === 'locality')
    && member.latitude !== null && member.longitude !== null) {
    target = { latitude: member.latitude, longitude: member.longitude, kind: member.category };
  }
  return { member, point, target, failed: !!current && !member };
}
