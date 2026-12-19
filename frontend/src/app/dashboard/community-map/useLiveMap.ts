import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

export type Mode = 'people' | 'households';
export interface MapPoint {
  id: number;
  latitude: number;
  longitude: number;
  people: number;
  households: number;
  uncertain: number;
}
export interface Directory { points: MapPoint[]; unplaced: number }
export interface Overview {
  cellSizeDegrees: number;
  cells: { x: number; y: number; count: number }[];
  visibleCount: number;
}
export type Snapshot = Directory | Overview;
interface Change { revision: string; connected: boolean }

export function useLiveMap(precise: boolean) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    let revision = '';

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
          if (!revision || revision !== change.revision || !change.connected) {
            const next = await read<Directory>('points');
            if (signal.aborted) return;
            setSnapshot(next);
            revision = change.revision;
          }
          delay = 300;
        } else {
          // Aggregate viewers receive thresholded counts only, never individual change events.
          const overview = await read<Overview>('overview');
          if (signal.aborted) return;
          setSnapshot(prev => JSON.stringify(prev) === JSON.stringify(overview) ? prev : overview);
        }
        setFailed(false);
      } catch {
        if (signal.aborted) return;
        setSnapshot(undefined);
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
  }, [precise, attempt]);

  return { snapshot, failed, retry: () => setAttempt(value => value + 1) };
}
