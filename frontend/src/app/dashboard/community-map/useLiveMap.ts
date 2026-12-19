import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { countFilters, type FilterOptions, type MapFilters } from './filters';

export type Mode = 'people' | 'households';
export interface MapPoint {
  id: number;
  latitude: number;
  longitude: number;
  people: number;
  households: number;
  uncertain: number;
}
export interface Directory { points: MapPoint[]; unplaced: number; options?: FilterOptions }
export interface Overview {
  cellSizeDegrees: number;
  cells: { x: number; y: number; count: number }[];
  visibleCount: number;
}
export type Snapshot = Directory | Overview;
interface Change { revision: string; connected: boolean }

export function useLiveMap(precise: boolean, filters: MapFilters) {
  const [result, setResult] = useState<{ snapshot: Snapshot; filters: MapFilters }>();
  const snapshot = result?.snapshot;
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    let revision = '';
    let lastSnapshotAt = 0;

    async function read<T>(path: string) {
      const result = await api.get<T>('/community-map/' + path,
        AbortSignal.any([signal, AbortSignal.timeout(30000)]));
      if (!result.data) throw new Error();
      return result.data;
    }

    async function update() {
      let delay = 10000;
      try {
        if (precise) {
          // Subscribe before the first snapshot so a concurrent commit cannot be missed.
          const change = await read<Change>('changes?since=' + encodeURIComponent(revision));
          if (signal.aborted) return;
          // Refresh periodically as ages can change without a database write.
          if (!revision || revision !== change.revision || !change.connected || Date.now() - lastSnapshotAt > 60000) {
            const next = countFilters(filters) ? (await api.post<Directory>('/community-map/points', filters, true,
              AbortSignal.any([signal, AbortSignal.timeout(30000)]))).data : await read<Directory>('points');
            if (!next) throw new Error();
            if (signal.aborted) return;
            setResult({ snapshot: next, filters });
            lastSnapshotAt = Date.now();
            revision = change.revision;
          }
          delay = 300;
        } else {
          // Aggregate viewers receive thresholded counts only, never individual change events.
          const overview = await read<Overview>('overview');
          if (signal.aborted) return;
          setResult(prev => JSON.stringify(prev?.snapshot) === JSON.stringify(overview)
            ? prev : { snapshot: overview, filters });
        }
        setFailed(false);
      } catch {
        if (signal.aborted) return;
        setResult(undefined);
        setFailed(true);
        revision = '';
        delay = 5000;
      }
      timer = setTimeout(update, delay);
    }
    void update();
    const refresh = () => { if (!document.hidden) setAttempt(value => value + 1); };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [precise, attempt, filters]);

  return { snapshot, filtering: !!result && result.filters !== filters, failed, retry: () => setAttempt(value => value + 1) };
}
