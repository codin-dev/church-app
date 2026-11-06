'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { projectsApi, type MemberProjectDto, type PublicProjectDto } from '@/lib/api/projects';
import { ProjectNotFoundError, ProjectRateLimitedError, publicProjectsApi } from '@/lib/api/publicProjects';

export type ProjectDataError = 'not_found' | 'rate_limited' | 'network';

export interface ProjectDataState {
  data: PublicProjectDto | MemberProjectDto | null;
  error: ProjectDataError | null;
  loading: boolean;
  loggedIn: boolean;
}

function readToken(): string | null {
  try {
    return localStorage.getItem('accessToken');
  } catch {
    return null;
  }
}

async function fetchPublic(slug: string): Promise<PublicProjectDto> {
  const response = await publicProjectsApi.get(slug);
  if (!response.data) throw new Error('Răspuns gol');
  return response.data;
}

/**
 * Loads a project: the member route when a token is present (falls back to the public route if
 * that fails; an expired session is renewed once, and if it cannot be the tokens are cleared and
 * `loggedIn` becomes false), the public route otherwise. With `refreshMs`, reloads periodically; a failed
 * refresh keeps the previous data and does not set `error`.
 */
export function useProjectData(slug: string, opts?: { refreshMs?: number }): ProjectDataState {
  const refreshMs = opts?.refreshMs;
  const [state, setState] = useState<ProjectDataState>({ data: null, error: null, loading: true, loggedIn: false });
  const hasData = useRef(false);

  const load = useCallback(async (cancelled: () => boolean) => {
    const hadToken = readToken() !== null;
    let data: PublicProjectDto | MemberProjectDto | null = null;
    let error: ProjectDataError | null = null;
    try {
      if (hadToken) {
        try {
          data = await projectsApi.memberGet(slug);
        } catch {
          data = await fetchPublic(slug);
        }
      } else {
        data = await fetchPublic(slug);
      }
    } catch (e) {
      error = e instanceof ProjectNotFoundError ? 'not_found'
        : e instanceof ProjectRateLimitedError ? 'rate_limited' : 'network';
    }
    // Read again: memberGet clears the tokens when the session could not be renewed.
    const loggedIn = readToken() !== null;
    if (cancelled()) return;
    if (data) {
      hasData.current = true;
      setState({ data, error: null, loading: false, loggedIn });
    } else if (hasData.current) {
      setState(prev => ({ ...prev, loading: false, loggedIn }));
    } else {
      setState({ data: null, error, loading: false, loggedIn });
    }
  }, [slug]);

  useEffect(() => {
    let cancelled = false;
    const isCancelled = () => cancelled;
    hasData.current = false;
    setState(prev => ({ ...prev, data: null, error: null, loading: true }));
    void load(isCancelled);
    const timer = refreshMs ? window.setInterval(() => void load(isCancelled), refreshMs) : undefined;
    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
    };
  }, [load, refreshMs]);

  return state;
}
