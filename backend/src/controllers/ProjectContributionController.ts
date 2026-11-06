import { Response } from 'express';
import { ProjectContributionService } from '../services/ProjectContributionService';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { ContributionKind } from '../types/projects';

const id = (value: string | string[]): number => parseInt(String(value), 10);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

export class ProjectContributionController {
  private service = new ProjectContributionService();

  list = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const q = req.query;
    const stage = str(q.stageId);
    const page = parseInt(str(q.page) ?? '1', 10);
    const limit = parseInt(str(q.limit) ?? '25', 10);
    const { items, total } = await this.service.list(id(req.params.id), {
      stageId: stage === 'none' ? 'none' : stage ? parseInt(stage, 10) : undefined,
      kind: str(q.kind) as ContributionKind | undefined,
      from: str(q.from),
      to: str(q.to),
      page,
      limit,
    });
    res.json({ success: true, data: { items, total, page, limit } });
  });

  getById = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.get(id(req.params.id), id(req.params.cid)) });
  });

  create = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await this.service.create(id(req.params.id), req.body, req.user!.id);
    res.status(201).json({ success: true, data });
  });

  update = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await this.service.update(id(req.params.id), id(req.params.cid), req.body, req.user!.id);
    res.json({ success: true, data });
  });

  remove = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await this.service.remove(id(req.params.id), id(req.params.cid), req.user!.id);
    res.status(204).send();
  });
}
