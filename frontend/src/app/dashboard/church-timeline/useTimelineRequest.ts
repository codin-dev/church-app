import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

export function useTimelineRequest<T>(path: string | null) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ path: string; attempt: number; data?: T }>();

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
    api.get<T>(path, signal)
      .then(({ data, success }) => {
        if (!controller.signal.aborted) setResult({ path, attempt, data: success ? data : undefined });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ path, attempt });
      });
    return () => controller.abort();
  }, [path, attempt]);

  const current = path && result?.path === path && result.attempt === attempt ? result : null;
  return { data: current?.data, failed: !!current && current.data === undefined, retry: () => setAttempt(n => n + 1) };
}
