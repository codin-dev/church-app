import { Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { HistoryService } from '../services/HistoryService';

const beforeOf = (req: AuthenticatedRequest) => (req.query.before ? Number(req.query.before) : undefined);

export class HistoryController {
  private history = new HistoryService();

  forMember = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.history.forMember(Number(req.params.id), beforeOf(req)) });
  });

  forSong = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.history.forSong(Number(req.params.id), beforeOf(req)) });
  });

  forRole = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.history.forRole(Number(req.params.id), beforeOf(req)) });
  });

  forUser = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.history.forUser(Number(req.params.id), beforeOf(req)) });
  });

  forFamily = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.history.forFamily(Number(req.params.id), beforeOf(req)) });
  });
}
