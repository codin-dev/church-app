import { Response } from 'express';
import { ProjectService } from '../services/ProjectService';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';

const id = (value: string | string[]): number => parseInt(String(value), 10);

export class ProjectController {
  private service = new ProjectService();

  list = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.list() });
  });

  getById = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.getDetail(id(req.params.id)) });
  });

  create = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await this.service.create(req.body, req.user!.id);
    res.status(201).json({ success: true, data });
  });

  update = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.update(id(req.params.id), req.body) });
  });

  remove = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await this.service.remove(id(req.params.id));
    res.status(204).send();
  });

  createStage = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await this.service.createStage(id(req.params.id), req.body);
    res.status(201).json({ success: true, data });
  });

  updateStage = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await this.service.updateStage(id(req.params.id), id(req.params.stageId), req.body);
    res.json({ success: true, data });
  });

  removeStage = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await this.service.removeStage(id(req.params.id), id(req.params.stageId));
    res.status(204).send();
  });

  reorderStages = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data = await this.service.reorderStages(id(req.params.id), req.body.stageIds);
    res.json({ success: true, data });
  });
}
