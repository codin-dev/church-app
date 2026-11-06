'use client';

import { useCallback, useEffect, useState } from 'react';
import { projectsApi, type PublicContributionDto } from '@/lib/api/projects';
import { publicProjectsApi } from '@/lib/api/publicProjects';

export const CONTRIBUTIONS_PAGE_SIZE = 20;

interface State { items: PublicContributionDto[]; total: number; page: number; loading: boolean; failed: boolean }

/**
 * Pages through a project's contributions, newest first. A signed-in member reads the member route
 * (so members-only projects work too); everyone else the public one. `loadMore` appends the next page.
 */
export function usePublicContributions(slug: string, asMember: boolean, stageId?: number) {
  const [state, setState] = useState<State>({ items: [], total: 0, page: 0, loading: true, failed: false });

  const fetchPage = useCallback((page: number) => {
    const q = { stageId, page, limit: CONTRIBUTIONS_PAGE_SIZE };
    return asMember ? projectsApi.memberContributions(slug, q) : publicProjectsApi.contributions(slug, q);
  }, [slug, asMember, stageId]);

  useEffect(() => {
    let stale = false;
    setState({ items: [], total: 0, page: 0, loading: true, failed: false });
    fetchPage(1)
      .then(r => !stale && setState({ items: r.items, total: r.total, page: 1, loading: false, failed: false }))
      .catch(() => !stale && setState(s => ({ ...s, loading: false, failed: true })));
    return () => { stale = true; };
  }, [fetchPage]);

  const loadMore = useCallback(() => {
    const next = state.page + 1;
    setState(s => ({ ...s, loading: true, failed: false }));
    fetchPage(next)
      .then(r => setState(s => ({ items: [...s.items, ...r.items], total: r.total, page: next, loading: false, failed: false })))
      .catch(() => setState(s => ({ ...s, loading: false, failed: true })));
  }, [fetchPage, state.page]);

  return { ...state, hasMore: state.items.length < state.total, loadMore };
}
