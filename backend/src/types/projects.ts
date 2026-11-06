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

export interface StageProgressInput {
  targetMode: TargetMode;
  targetAmount: number | null;
  autoThresholds: boolean;
  thresholds: readonly { readonly amount: number; readonly label: string }[];
}

// Database rows (camelCase; NUMERIC -> number, DATE -> 'YYYY-MM-DD', TIMESTAMPTZ -> ISO string)
export interface ProjectRow {
  id: number;
  title: string;
  slug: string;
  description: string | null;
  visibility: ProjectVisibility;
  status: ProjectStatus;
  contributionInfo: string | null;
  createdBy: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface StageRow {
  id: number;
  projectId: number;
  position: number;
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
  createdAt: string;
  updatedAt: string;
}

export interface ThresholdRow {
  id: number;
  stageId: number;
  amount: number;
  label: string;
}

export interface ContributionRow {
  id: number;
  projectId: number;
  stageId: number | null;
  kind: ContributionKind;
  amount: number;
  contributedOn: string;
  memberId: number | null;
  method: ContributionMethod | null;
  description: string | null;
  envelopeCount: number | null;
  internalNote: string | null;
  createdBy: number | null;
  updatedBy: number | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  deletedBy: number | null;
}

export interface StageWithThresholds extends StageRow {
  thresholds: ThresholdRow[];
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

export interface ContributionListFilter {
  stageId?: number | 'none';
  kind?: ContributionKind;
  from?: string;
  to?: string;
  page: number;
  limit: number;
}

/** One contribution on the public list: no member, description or note — by construction. */
export interface PublicContributionDto {
  contributedOn: string;
  kind: ContributionKind;
  /** Cash, transfer or card — individual contributions only. */
  method: ContributionMethod | null;
  envelopeCount: number | null;
  amount: number;
  /** null for the project in general and for stages hidden from the public. */
  stageId: number | null;
}

export interface PublicContributionFilter { stageId?: number; page: number; limit: number }

export interface StageTotals { raised: number; count: number; lastOn: string | null }

// Read-side DTOs. Public/member DTOs are built field by field (see ProjectReadService).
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

export interface AdminProjectListItem {
  id: number;
  title: string;
  slug: string;
  visibility: ProjectVisibility;
  status: ProjectStatus;
  totalRaised: number;
  currentStage: { title: string; progress: StageProgress } | null;
}
