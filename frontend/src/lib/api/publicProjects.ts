import type { ApiResponse } from '@/types';
import { contributionQueryString, type PublicContributionDto, type PublicContributionQuery, type PublicProjectDto } from './projects';
import { API_BASE } from '../apiBase';

/** Thrown when the public route answers 404 (unknown, draft or members-only project). */
export class ProjectNotFoundError extends Error {
  constructor() {
    super('Proiectul nu a fost găsit');
    this.name = 'ProjectNotFoundError';
  }
}

/** Thrown when the public route answers 429 (too many requests from this network). */
export class ProjectRateLimitedError extends Error {
  constructor() {
    super('Sunt multe cereri acum. Încearcă din nou peste un minut.');
    this.name = 'ProjectRateLimitedError';
  }
}

async function publicRead<T>(path: string): Promise<ApiResponse<T>> {
  const response = await fetch(`${API_BASE}${path}`, { headers: { Accept: 'application/json' }, cache: 'no-store' });
  if (response.status === 404) throw new ProjectNotFoundError();
  if (response.status === 429) throw new ProjectRateLimitedError();
  let body: ApiResponse<T>;
  try {
    body = await response.json();
  } catch {
    throw new Error('Serviciul este temporar indisponibil. Încercați din nou.');
  }
  if (!response.ok || !body.success) throw new Error(body.message || 'Eroare de server');
  return body;
}

export const publicProjectsApi = {
  /**
   * No-auth read of a public project. Rejects with ProjectNotFoundError on 404,
   * ProjectRateLimitedError on 429, Error otherwise.
   */
  get: (slug: string): Promise<ApiResponse<PublicProjectDto>> =>
    publicRead<PublicProjectDto>(`/public/projects/${encodeURIComponent(slug)}`),

  /** No-auth list of a public project's contributions (no names). Same errors as `get`. */
  contributions: async (slug: string, q: PublicContributionQuery): Promise<{ items: PublicContributionDto[]; total: number }> => {
    const body = await publicRead<{ items: PublicContributionDto[]; total: number }>(
      `/public/projects/${encodeURIComponent(slug)}/contributions${contributionQueryString(q)}`
    );
    return { items: body.data?.items ?? [], total: body.data?.total ?? 0 };
  },
};
