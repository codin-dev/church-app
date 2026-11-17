import { Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { MemberTagService } from '../services/MemberTagService';

/** Tags on members, for the people who handle member records (never the member themself). */
export class MemberTagController {
  private service = new MemberTagService();

  list = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.list() });
  });

  create = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const tag = await this.service.create(req.body.name, { userId: req.user!.id });
    res.status(201).json({ success: true, data: tag });
  });

  rename = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const tag = await this.service.rename(Number(req.params.id), req.body.name, { userId: req.user!.id });
    res.json({ success: true, data: tag });
  });

  remove = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.remove(Number(req.params.id), { userId: req.user!.id }) });
  });

  ofMember = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.service.tagsOfMember(Number(req.params.id)) });
  });

  setForMember = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const tags = await this.service.setMemberTags(Number(req.params.id), req.body.tagIds.map(Number), { userId: req.user!.id });
    res.json({ success: true, data: tags });
  });
}
