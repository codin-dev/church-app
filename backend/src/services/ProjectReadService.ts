import { ProjectRepository } from '../repositories/ProjectRepository';
import { ProjectContributionRepository } from '../repositories/ProjectContributionRepository';
import { UserRepository } from '../repositories/UserRepository';
import { NotFoundError } from '../utils/errors';
import { computeStageProgress } from './projectProgress';
import {
  AdminProjectDto, AdminProjectListItem, AdminStageDto, MemberProjectDto, ProjectRow, PublicContributionDto,
  PublicContributionFilter, PublicProjectDto, PublicStageDto, StageTotals, StageWithThresholds,
} from '../types/projects';

type Totals = { raised: number; count: number; lastCreatedAt?: string | null };
type ContributionPage = { items: PublicContributionDto[]; total: number };
type History = { month: string; cumulative: number }[];

const NOT_FOUND = 'Proiectul nu a fost găsit.';
const EMPTY_TOTALS: StageTotals = { raised: 0, count: 0, lastOn: null };
const progressOf = (s: StageWithThresholds, raised: number) => computeStageProgress(s, raised);

function toPublicStageDto(s: StageWithThresholds, t: StageTotals, history: History): PublicStageDto {
  return {
    id: s.id,
    position: s.position,
    title: s.title,
    description: s.description,
    status: s.status,
    targetMode: s.targetMode,
    displayStyle: s.displayStyle,
    brickValue: s.brickValue,
    completedAt: s.completedAt,
    progress: progressOf(s, t.raised),
    contributionCount: t.count,
    lastContributionOn: t.lastOn,
    monthlyHistory: history,
  };
}

/** Newest valid ISO timestamp among the candidates (empty or invalid values are ignored). */
function latest(candidates: (string | null | undefined)[]): string | null {
  let best: number | null = null;
  for (const c of candidates) {
    const t = c ? Date.parse(c) : Number.NaN;
    if (!Number.isNaN(t) && (best === null || t > best)) best = t;
  }
  return best === null ? null : new Date(best).toISOString();
}

/** Builds the public DTO field by field: nothing from a row leaks unless it is listed here. */
export function toPublicProjectDto(
  project: ProjectRow,
  stages: StageWithThresholds[],
  totals: Totals,
  stageTotals: Map<number, StageTotals>,
  histories: Map<number, History>
): PublicProjectDto {
  const visible = stages.filter(s => s.isPublic).sort((a, b) => a.position - b.position);
  const current = visible.find(s => s.status === 'active');
  return {
    slug: project.slug,
    title: project.title,
    description: project.description,
    contributionInfo: project.contributionInfo,
    visibility: project.visibility === 'public' ? 'public' : 'members',
    totalRaised: totals.raised,
    contributionCount: totals.count,
    stages: visible.map(s => toPublicStageDto(s, stageTotals.get(s.id) ?? EMPTY_TOTALS, histories.get(s.id) ?? [])),
    currentStageId: current ? current.id : null,
    // „Actualizat la”: the project, a visible stage or a new contribution, whichever is newest.
    updatedAt: latest([project.updatedAt, ...visible.map(s => s.updatedAt), totals.lastCreatedAt]) ?? project.updatedAt,
  };
}

function toAdminStageDto(s: StageWithThresholds, t: StageTotals): AdminStageDto {
  const { monthlyHistory: _omit, ...pub } = toPublicStageDto(s, t, []);
  return {
    ...pub,
    isPublic: s.isPublic,
    targetAmount: s.targetAmount,
    autoThresholds: s.autoThresholds,
    thresholds: s.thresholds.map(x => ({ amount: x.amount, label: x.label })),
    raised: t.raised,
  };
}

export class ProjectReadService {
  constructor(
    private projects = new ProjectRepository(),
    private contributions = new ProjectContributionRepository(),
    private users = new UserRepository()
  ) {}

  /** Archived projects are left out unless asked for — only the admin may ask (see the controller). */
  async adminList(includeArchived = false): Promise<AdminProjectListItem[]> {
    const all = await this.projects.findAll();
    return this.listItems(includeArchived ? all : all.filter(p => p.status !== 'archived'), () => true);
  }

  async memberList(): Promise<AdminProjectListItem[]> {
    const all = await this.projects.findAll();
    return this.listItems(all.filter(p => p.visibility !== 'draft' && p.status !== 'archived'), s => s.isPublic);
  }

  async adminDetail(id: number, canSeeArchived = false): Promise<AdminProjectDto> {
    const project = await this.projects.findById(id);
    if (!project || (project.status === 'archived' && !canSeeArchived)) throw new NotFoundError(NOT_FOUND);
    const [stages, totals, stageTotals, recent] = await Promise.all([
      this.projects.listStages(id),
      this.contributions.projectTotals(id),
      this.contributions.stageTotals(id),
      this.contributions.list(id, { page: 1, limit: 5 }),
    ]);
    return {
      id: project.id,
      title: project.title,
      slug: project.slug,
      description: project.description,
      visibility: project.visibility,
      status: project.status,
      contributionInfo: project.contributionInfo,
      totalRaised: totals.raised,
      contributionCount: totals.count,
      raisedThisMonth: totals.raisedThisMonth,
      stages: stages.map(s => toAdminStageDto(s, stageTotals.get(s.id) ?? EMPTY_TOTALS)),
      recentContributions: recent.items,
    };
  }

  async publicBySlug(slug: string): Promise<PublicProjectDto> {
    const project = await this.projects.findBySlug(slug);
    if (!project || project.visibility !== 'public' || project.status !== 'active') {
      throw new NotFoundError(NOT_FOUND);
    }
    return this.buildPublic(project);
  }

  async memberBySlug(slug: string, userId: number): Promise<MemberProjectDto> {
    const project = await this.projects.findBySlug(slug);
    if (!project || project.visibility === 'draft' || project.status === 'archived') throw new NotFoundError(NOT_FOUND);
    const dto = await this.buildPublic(project);
    const user = await this.users.findById(userId);
    const memberId = user?.member_id ?? null;
    const mine = memberId === null
      ? { total: 0, items: [] }
      : await this.contributions.forMember(project.id, memberId);
    return {
      ...dto,
      myContributions: {
        total: mine.total,
        items: mine.items.map(i => ({ contributedOn: i.contributedOn, amount: i.amount, stageId: i.stageId })),
      },
    };
  }

  /** Contributions of a public, active project, for anyone. */
  async publicContributions(slug: string, f: PublicContributionFilter): Promise<ContributionPage> {
    const project = await this.projects.findBySlug(slug);
    if (!project || project.visibility !== 'public' || project.status !== 'active') {
      throw new NotFoundError(NOT_FOUND);
    }
    return this.contributionPage(project, f);
  }

  /** Contributions of any non-draft, non-archived project, for a signed-in member (same rule as memberBySlug). */
  async memberContributions(slug: string, f: PublicContributionFilter): Promise<ContributionPage> {
    const project = await this.projects.findBySlug(slug);
    if (!project || project.visibility === 'draft' || project.status === 'archived') throw new NotFoundError(NOT_FOUND);
    return this.contributionPage(project, f);
  }

  /** Stages hidden from the public are reported as „the project in general”, and cannot be filtered on. */
  private async contributionPage(project: ProjectRow, f: PublicContributionFilter): Promise<ContributionPage> {
    const stages = await this.projects.listStages(project.id);
    const visible = new Set(stages.filter(s => s.isPublic).map(s => s.id));
    if (f.stageId !== undefined && !visible.has(f.stageId)) return { items: [], total: 0 };
    const page = await this.contributions.listPublic(project.id, f);
    return {
      total: page.total,
      items: page.items.map(c => ({
        contributedOn: c.contributedOn,
        kind: c.kind,
        method: c.kind === 'individual' ? c.method : null,
        envelopeCount: c.kind === 'aggregate' ? c.envelopeCount : null,
        amount: c.amount,
        stageId: c.stageId !== null && visible.has(c.stageId) ? c.stageId : null,
      })),
    };
  }

  private async buildPublic(project: ProjectRow): Promise<PublicProjectDto> {
    const [stages, totals, stageTotals] = await Promise.all([
      this.projects.listStages(project.id),
      this.contributions.projectTotals(project.id),
      this.contributions.stageTotals(project.id),
    ]);
    const visible = stages.filter(s => s.isPublic);
    const histories = new Map<number, History>();
    await Promise.all(visible.map(async s => {
      histories.set(s.id, await this.contributions.monthlyCumulative(s.id));
    }));
    return toPublicProjectDto(project, stages, totals, stageTotals, histories);
  }

  private async listItems(
    projects: ProjectRow[],
    stageFilter: (s: StageWithThresholds) => boolean
  ): Promise<AdminProjectListItem[]> {
    return Promise.all(projects.map(async p => {
      const [stages, totals, stageTotals] = await Promise.all([
        this.projects.listStages(p.id),
        this.contributions.projectTotals(p.id),
        this.contributions.stageTotals(p.id),
      ]);
      const current = stages
        .filter(stageFilter)
        .sort((a, b) => a.position - b.position)
        .find(s => s.status === 'active');
      return {
        id: p.id,
        title: p.title,
        slug: p.slug,
        visibility: p.visibility,
        status: p.status,
        totalRaised: totals.raised,
        currentStage: current
          ? { title: current.title, progress: progressOf(current, (stageTotals.get(current.id) ?? EMPTY_TOTALS).raised) }
          : null,
      };
    }));
  }
}
