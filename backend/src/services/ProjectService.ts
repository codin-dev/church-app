import { ProjectRepository } from '../repositories/ProjectRepository';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors';
import { slugify } from '../utils/slug';
import { todayInBucharest } from '../utils/bucharestDate';
import { ProjectInput, ProjectRow, StageInput, StageWithThresholds } from '../types/projects';

/** The brick wall stays legible (and cheap to render) up to this many bricks. */
export const MAX_BRICKS = 120;

export class ProjectService {
  constructor(private repo = new ProjectRepository()) {}

  async list(): Promise<ProjectRow[]> {
    return this.repo.findAll();
  }

  async getDetail(id: number): Promise<ProjectRow & { stages: StageWithThresholds[] }> {
    const project = await this.requireProject(id);
    return { ...project, stages: await this.repo.listStages(id) };
  }

  async create(input: ProjectInput, userId: number): Promise<ProjectRow> {
    const slug = input.slug ? await this.assertSlugFree(input.slug) : await this.uniqueSlug(input.title);
    return this.repo.create({
      ...input, slug, createdBy: userId,
      description: input.description ?? null, contributionInfo: input.contributionInfo ?? null,
    });
  }

  async update(id: number, input: Partial<ProjectInput>): Promise<ProjectRow> {
    await this.requireProject(id);
    if (input.slug) await this.assertSlugFree(input.slug, id);
    const updated = await this.repo.update(id, input);
    if (!updated) throw new NotFoundError('Proiectul nu a fost găsit.');
    return updated;
  }

  async remove(id: number): Promise<void> {
    await this.requireProject(id);
    if ((await this.repo.countContributions(id)) > 0) {
      throw new ConflictError('Proiectul are contribuții. Arhivează-l în loc să-l ștergi.');
    }
    await this.repo.delete(id);
  }

  async createStage(projectId: number, input: StageInput): Promise<StageWithThresholds> {
    await this.requireProject(projectId);
    const stage = this.normalizeStage(input);
    this.assertStageRules(stage);
    return this.repo.createStage(projectId, stage);
  }

  async updateStage(
    projectId: number, stageId: number, input: Partial<StageInput>
  ): Promise<StageWithThresholds> {
    const existing = await this.requireStage(projectId, stageId);
    const merged = this.mergeStage(existing, input);
    await this.repo.updateStage(stageId, merged, input.thresholds !== undefined);
    return (await this.repo.findStage(projectId, stageId))!;
  }

  async removeStage(projectId: number, stageId: number): Promise<void> {
    await this.requireStage(projectId, stageId);
    if ((await this.repo.countContributions(projectId, stageId)) > 0) {
      throw new ConflictError('Etapa are contribuții. Mută-le sau arhivează proiectul.');
    }
    await this.repo.deleteStage(stageId);
  }

  async reorderStages(projectId: number, ids: number[]): Promise<StageWithThresholds[]> {
    await this.requireProject(projectId);
    const existing = (await this.repo.listStages(projectId)).map(s => s.id).sort((a, b) => a - b);
    if (!Array.isArray(ids) || ids.length !== existing.length) {
      throw new ValidationError('Lista etapelor nu corespunde proiectului.');
    }
    const requested = [...ids].sort((a, b) => a - b);
    const matches = existing.every((id, i) => id === requested[i]);
    if (!matches) throw new ValidationError('Lista etapelor nu corespunde proiectului.');
    await this.repo.reorderStages(projectId, ids);
    return this.repo.listStages(projectId);
  }

  /** PUT = partial update: only fields present in `input` override the stored stage. */
  private mergeStage(existing: StageWithThresholds, input: Partial<StageInput>): StageInput {
    const present = Object.fromEntries(
      Object.entries(input).filter(([, v]) => v !== undefined)
    ) as Partial<StageInput>;
    const merged: StageInput = {
      title: existing.title,
      description: existing.description,
      targetMode: existing.targetMode,
      targetAmount: existing.targetAmount,
      autoThresholds: existing.autoThresholds,
      displayStyle: existing.displayStyle,
      brickValue: existing.brickValue,
      status: existing.status,
      isPublic: existing.isPublic,
      completedAt: existing.completedAt,
      thresholds: existing.thresholds.map(t => ({ amount: t.amount, label: t.label })),
      ...present,
    };
    if (merged.displayStyle === 'bricks' && !merged.brickValue) merged.brickValue = 1000;
    if (present.status === 'completed' && existing.status !== 'completed' && !merged.completedAt) {
      merged.completedAt = todayInBucharest();
    }
    this.assertStageRules(merged);
    return merged;
  }

  private assertStageRules(stage: StageInput): void {
    if (stage.targetMode === 'fixed' && !(stage.targetAmount && stage.targetAmount > 0)) {
      throw new ValidationError('Introdu suma necesară.');
    }
    if (stage.displayStyle === 'bricks' && stage.targetMode === 'fixed' && stage.targetAmount && stage.brickValue
      && stage.targetAmount / stage.brickValue > MAX_BRICKS) {
      throw new ValidationError(
        `Valoarea unei cărămizi e prea mică pentru această sumă (maximum ${MAX_BRICKS} de cărămizi).`
      );
    }
  }

  private normalizeStage(input: StageInput): StageInput {
    const displayStyle = input.displayStyle ?? 'bar';
    const status = input.status ?? 'planned';
    const brickValue = displayStyle === 'bricks' && !input.brickValue ? 1000 : (input.brickValue ?? null);
    const completedAt = status === 'completed' && !input.completedAt
      ? todayInBucharest()
      : (input.completedAt ?? null);
    return {
      ...input,
      description: input.description ?? null,
      targetAmount: input.targetAmount ?? null,
      autoThresholds: input.autoThresholds ?? true,
      isPublic: input.isPublic ?? true,
      thresholds: input.thresholds ?? [],
      displayStyle, status, brickValue, completedAt,
    };
  }

  private async requireProject(id: number): Promise<ProjectRow> {
    const project = await this.repo.findById(id);
    if (!project) throw new NotFoundError('Proiectul nu a fost găsit.');
    return project;
  }

  private async requireStage(projectId: number, stageId: number): Promise<StageWithThresholds> {
    const stage = await this.repo.findStage(projectId, stageId);
    if (!stage) throw new NotFoundError('Etapa nu a fost găsită.');
    return stage;
  }

  private async assertSlugFree(slug: string, exceptId?: number): Promise<string> {
    if (await this.repo.slugExists(slug, exceptId)) {
      throw new ConflictError(`Adresa „${slug}” este deja folosită de alt proiect.`);
    }
    return slug;
  }

  private async uniqueSlug(title: string): Promise<string> {
    const base = slugify(title) || 'proiect';
    let candidate = base;
    for (let n = 2; await this.repo.slugExists(candidate); n++) {
      candidate = `${base.slice(0, 120 - String(n).length - 1)}-${n}`;
    }
    return candidate;
  }
}
