import { Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { CommitteeRoleInput, CommitteeRoleService } from '../services/CommitteeRoleService';

/** Setări → Roluri în comitete: the roles a committee member can hold. */
export class CommitteeRoleController {
  private service = new CommitteeRoleService();

  list = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.list() });
  });

  create = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.status(201).json({ success: true, data: await this.service.create(inputFrom(req.body), req.user!.id) });
  });

  update = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.update(String(req.params.key), inputFrom(req.body), req.user!.id) });
  });

  delete = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await this.service.delete(String(req.params.key), req.user!.id);
    res.json({ success: true });
  });
}

function inputFrom(body: Record<string, unknown>): CommitteeRoleInput {
  return { label: String(body.label ?? ''), sortOrder: typeof body.sortOrder === 'number' ? body.sortOrder : undefined };
}
