import type { ApiResponse } from '@/types';
import { api as apiClient, clearStoredTokens } from '../api';
import { API_BASE } from '../apiBase';

// Mirrors backend/src/types/projects.ts (read-side DTOs). Keep the names identical.
export type ProjectVisibility = 'draft' | 'members' | 'public';
export type ProjectStatus = 'active' | 'archived';
export type TargetMode = 'fixed' | 'open' | 'none';
export type DisplayStyle = 'bar' | 'bricks';
export type StageStatus = 'planned' | 'active' | 'completed';
export type ContributionKind = 'individual' | 'aggregate';
export type ContributionMethod = 'cash' | 'transfer' | 'card';

export interface Threshold { amount: number; label: string | null; auto: boolean }

export type StageProgress =
  | { mode: 'fixed'; raised: number; target: number; remaining: number; pct: number; reached: boolean }
  | { mode: 'open'; raised: number; next: Threshold | null; after: Threshold | null;
      reachedThresholds: Threshold[]; remainingToNext: number | null; pctToNext: number | null }
  | { mode: 'none'; raised: number };

export interface PublicStageDto {
  id: number;
  position: number;
  title: string;
  description: string | null;
  status: StageStatus;
  targetMode: TargetMode;
  displayStyle: DisplayStyle;
  brickValue: number | null;
  completedAt: string | null;
  progress: StageProgress;
  contributionCount: number;
  lastContributionOn: string | null;
  monthlyHistory: { month: string; cumulative: number }[];
}

export interface PublicProjectDto {
  slug: string;
  title: string;
  description: string | null;
  contributionInfo: string | null;
  visibility: 'members' | 'public';
  totalRaised: number;
  contributionCount: number;
  stages: PublicStageDto[];
  currentStageId: number | null;
  updatedAt: string;
}

export interface MemberProjectDto extends PublicProjectDto {
  myContributions: {
    total: number;
    items: { contributedOn: string; amount: number; stageId: number | null }[];
  };
}

export interface AdminProjectListItem {
  id: number;
  title: string;
  slug: string;
  visibility: ProjectVisibility;
  status: ProjectStatus;
  totalRaised: number;
  currentStage: { title: string; progress: StageProgress } | null;
}

export interface ProjectInput {
  title: string;
  slug?: string;
  description: string | null;
  visibility: ProjectVisibility;
  status: ProjectStatus;
  contributionInfo: string | null;
}

export interface StageInput {
  title: string;
  description: string | null;
  targetMode: TargetMode;
  targetAmount: number | null;
  autoThresholds: boolean;
  displayStyle: DisplayStyle;
  brickValue: number | null;
  status: StageStatus;
  isPublic: boolean;
  completedAt: string | null;
  thresholds: { amount: number; label: string }[];
}

export interface AdminContributionDto {
  id: number;
  projectId: number;
  stageId: number | null;
  stageTitle: string | null;
  kind: ContributionKind;
  amount: number;
  contributedOn: string;
  memberId: number | null;
  memberName: string | null;
  method: ContributionMethod | null;
  description: string | null;
  envelopeCount: number | null;
  internalNote: string | null;
  createdAt: string;
}

export interface ContributionInput {
  kind: ContributionKind;
  amount: number;
  contributedOn: string;
  stageId: number | null;
  memberId: number | null;
  method: ContributionMethod | null;
  description: string | null;
  envelopeCount: number | null;
  internalNote: string | null;
}

export interface ContributionFilters {
  stageId?: number | 'none';
  kind?: ContributionKind;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface AdminStageDto extends Omit<PublicStageDto, 'monthlyHistory'> {
  isPublic: boolean;
  targetAmount: number | null;
  autoThresholds: boolean;
  thresholds: { amount: number; label: string }[];
  raised: number;
}

export interface AdminProjectDto {
  id: number;
  title: string;
  slug: string;
  description: string | null;
  visibility: ProjectVisibility;
  status: ProjectStatus;
  contributionInfo: string | null;
  totalRaised: number;
  contributionCount: number;
  raisedThisMonth: number;
  stages: AdminStageDto[];
  recentContributions: AdminContributionDto[];
}

/** One contribution on the public list: date, kind and amount only — never who gave it. */
export interface PublicContributionDto {
  contributedOn: string;
  kind: ContributionKind;
  /** Individual contributions only. */
  method: ContributionMethod | null;
  envelopeCount: number | null;
  amount: number;
  /** null: the project in general (or a stage not shown publicly). */
  stageId: number | null;
}

export interface PublicContributionQuery { stageId?: number; page?: number; limit?: number }

export function contributionQueryString(q: PublicContributionQuery): string {
  const query = new URLSearchParams();
  (Object.entries(q) as [string, number | undefined][]).forEach(([k, v]) => { if (v !== undefined) query.set(k, String(v)); });
  const qs = query.toString();
  return qs ? `?${qs}` : '';
}

export function isMemberProject(p: PublicProjectDto | MemberProjectDto): p is MemberProjectDto {
  return 'myContributions' in p && p.myContributions != null;
}

/** The member read got a 401 and the session could not be renewed; the stored tokens were cleared. */
export class MemberSessionEndedError extends Error {
  constructor() {
    super('Sesiunea a expirat');
    this.name = 'MemberSessionEndedError';
  }
}

export const projectsApi = {
  /**
   * Project as seen by a signed-in member (includes `myContributions`), for the public pages:
   * a plain fetch with the Bearer token that never redirects. On 401 it renews the session through
   * the app-wide refresh (`tryRefresh`) and retries. If the server rejects the refresh token the
   * tokens are cleared and it rejects with MemberSessionEndedError; if the refresh is only
   * unavailable (network, 5xx) the tokens are kept and it rejects with a plain Error. Rejects on any
   * other non-2xx as well, so the caller can fall back to the public route.
   */
  memberGet: async (slug: string): Promise<MemberProjectDto> => {
    const request = (token: string | null) => fetch(`${API_BASE}/member-projects/${encodeURIComponent(slug)}`, {
      headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      cache: 'no-store',
    });
    const usedToken = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null;
    let response = await request(usedToken);
    if (response.status === 401) {
      const renewed = await apiClient.tryRefresh(usedToken);
      if (renewed.status === 'rejected') throw new MemberSessionEndedError();
      if (renewed.status === 'unavailable') throw new Error('Sesiunea nu a putut fi reînnoită acum');
      response = await request(renewed.accessToken);
      if (response.status === 401) {
        clearStoredTokens();
        throw new MemberSessionEndedError();
      }
    }
    if (!response.ok) throw new Error(`member-projects ${response.status}`);
    const body = (await response.json()) as ApiResponse<MemberProjectDto>;
    if (!body.success || !body.data) throw new Error(body.message || 'Proiectul nu a fost găsit');
    return body.data;
  },

  /** Contributions list of a project for a signed-in member (members-only projects included). */
  memberContributions: async (slug: string, q: PublicContributionQuery): Promise<{ items: PublicContributionDto[]; total: number }> => {
    const response = await apiClient.get<{ items: PublicContributionDto[]; total: number }>(
      `/member-projects/${encodeURIComponent(slug)}/contributions${contributionQueryString(q)}`
    );
    return { items: response.data?.items ?? [], total: response.data?.total ?? 0 };
  },

  /** Projects visible to the signed-in member. */
  memberList: async (): Promise<AdminProjectListItem[]> => {
    const response = await apiClient.get<AdminProjectListItem[]>('/member-projects');
    return response.data ?? [];
  },

  // --- Admin (dashboard) ---
  /** includeArchived only takes effect for the admin; the server ignores it for everyone else. */
  list: async (includeArchived = false): Promise<AdminProjectListItem[]> => {
    const response = await apiClient.get<AdminProjectListItem[]>(includeArchived ? '/projects?archived=true' : '/projects');
    return response.data ?? [];
  },

  get: async (id: number): Promise<AdminProjectDto> => {
    const response = await apiClient.get<AdminProjectDto>(`/projects/${id}`);
    if (!response.data) throw new Error(response.message || 'Proiectul nu a fost găsit');
    return response.data;
  },

  create: async (input: ProjectInput): Promise<{ id: number; slug: string }> => {
    const response = await apiClient.post<{ id: number; slug: string }>('/projects', input);
    if (!response.data) throw new Error(response.message || 'Proiectul nu a putut fi creat');
    return response.data;
  },

  /** Partial update: send only the changed fields. */
  update: async (id: number, input: Partial<ProjectInput>): Promise<void> => {
    await apiClient.put(`/projects/${id}`, input);
  },

  remove: async (id: number): Promise<void> => {
    await apiClient.delete(`/projects/${id}`);
  },

  reorderStages: async (id: number, stageIds: number[]): Promise<void> => {
    await apiClient.put(`/projects/${id}/stage-order`, { stageIds });
  },

  /** Partial update: the dashboard only sends `{ isPublic }`. */
  updateStage: async (id: number, stageId: number, input: Partial<StageInput>): Promise<void> => {
    await apiClient.put(`/projects/${id}/stages/${stageId}`, input);
  },

  createStage: async (id: number, input: StageInput): Promise<AdminStageDto> => {
    const response = await apiClient.post<AdminStageDto>(`/projects/${id}/stages`, input);
    if (!response.data) throw new Error(response.message || 'Etapa nu a putut fi creată');
    return response.data;
  },

  /** Rejects with the server's Romanian message on 409 (the stage has contributions). */
  removeStage: async (id: number, stageId: number): Promise<void> => {
    await apiClient.delete(`/projects/${id}/stages/${stageId}`);
  },

  // --- Contribuții ---
  listContributions: async (id: number, filters: ContributionFilters = {}): Promise<{ items: AdminContributionDto[]; total: number }> => {
    const query = new URLSearchParams();
    (Object.entries(filters) as [string, string | number | undefined][]).forEach(([k, v]) => {
      if (v !== undefined && v !== '') query.set(k, String(v));
    });
    const qs = query.toString();
    const response = await apiClient.get<{ items: AdminContributionDto[]; total: number }>(`/projects/${id}/contributions${qs ? `?${qs}` : ''}`);
    return { items: response.data?.items ?? [], total: response.data?.total ?? 0 };
  },

  getContribution: async (id: number, cid: number): Promise<AdminContributionDto> => {
    const response = await apiClient.get<AdminContributionDto>(`/projects/${id}/contributions/${cid}`);
    if (!response.data) throw new Error(response.message || 'Contribuția nu a fost găsită.');
    return response.data;
  },

  createContribution: async (id: number, input: ContributionInput): Promise<void> => {
    await apiClient.post(`/projects/${id}/contributions`, input);
  },

  /** Partial update: send only the changed fields. */
  updateContribution: async (id: number, cid: number, input: Partial<ContributionInput>): Promise<void> => {
    await apiClient.put(`/projects/${id}/contributions/${cid}`, input);
  },

  removeContribution: async (id: number, cid: number): Promise<void> => {
    await apiClient.delete(`/projects/${id}/contributions/${cid}`);
  },
};
