import { ProjectContributionRepository } from '../repositories/ProjectContributionRepository';
import { ProjectRepository } from '../repositories/ProjectRepository';
import { NotFoundError, ValidationError } from '../utils/errors';
import { AdminContributionDto, ContributionInput, ContributionListFilter } from '../types/projects';

type Raw = Partial<ContributionInput>;

export class ProjectContributionService {
  constructor(
    private repo = new ProjectContributionRepository(),
    private projects = new ProjectRepository()
  ) {}

  async list(projectId: number, filter: ContributionListFilter) {
    await this.requireProject(projectId);
    return this.repo.list(projectId, filter);
  }

  async get(projectId: number, id: number): Promise<AdminContributionDto> {
    await this.requireProject(projectId);
    return this.requireContribution(projectId, id);
  }

  async create(projectId: number, raw: Raw, userId: number): Promise<AdminContributionDto> {
    await this.requireProject(projectId);
    const input = await this.normalize(projectId, raw);
    return this.repo.create(projectId, input, userId);
  }

  async update(projectId: number, id: number, raw: Raw, userId: number): Promise<AdminContributionDto> {
    await this.requireProject(projectId);
    const existing = await this.requireContribution(projectId, id);
    const merged: Raw = {
      kind: existing.kind, amount: existing.amount, contributedOn: existing.contributedOn,
      stageId: existing.stageId, memberId: existing.memberId, method: existing.method,
      description: existing.description, envelopeCount: existing.envelopeCount,
      internalNote: existing.internalNote,
    };
    for (const key of Object.keys(merged) as Array<keyof Raw>) {
      if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
      const value = raw[key];
      if (value !== undefined) (merged as Record<string, unknown>)[key] = value;
    }
    const input = await this.normalize(projectId, merged);
    await this.repo.update(id, input, userId);
    return (await this.repo.findById(projectId, id))!;
  }

  async remove(projectId: number, id: number, userId: number): Promise<void> {
    await this.requireProject(projectId);
    await this.requireContribution(projectId, id);
    await this.repo.softDelete(id, userId);
  }

  private async normalize(projectId: number, raw: Raw): Promise<ContributionInput> {
    const stageId = raw.stageId ?? null;
    if (stageId !== null && !(await this.projects.findStage(projectId, stageId))) {
      throw new ValidationError('Etapa aleasă nu aparține acestui proiect.');
    }
    const base = {
      kind: raw.kind!, amount: raw.amount!, contributedOn: raw.contributedOn!, stageId,
      internalNote: raw.internalNote ?? null,
    };
    if (raw.kind === 'aggregate') {
      return {
        ...base, memberId: null, method: null,
        description: raw.description?.trim() || 'Colectă', envelopeCount: raw.envelopeCount ?? null,
      };
    }
    if (!raw.method) throw new ValidationError('Alege cum a fost dată contribuția.');
    const memberId = raw.memberId ?? null;
    if (memberId !== null && !(await this.repo.memberExists(memberId))) {
      throw new ValidationError('Membrul ales nu există.');
    }
    return {
      ...base, memberId, method: raw.method,
      description: raw.description ?? null, envelopeCount: null,
    };
  }

  private async requireProject(id: number) {
    const project = await this.projects.findById(id);
    if (!project) throw new NotFoundError('Proiectul nu a fost găsit.');
    return project;
  }

  private async requireContribution(projectId: number, id: number) {
    const found = await this.repo.findById(projectId, id);
    if (!found) throw new NotFoundError('Contribuția nu a fost găsită.');
    return found;
  }
}
