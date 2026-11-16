import { Request, Response } from 'express';
import { AccountClaimReviewService } from '../services/AccountClaimReviewService';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';

const actor = (req: Request) => (req as AuthenticatedRequest).user!.id;
const userIdOf = (req: Request) => Number(req.params.userId);

/** The approvers' list of accounts activated online. */
export class AccountClaimReviewController {
  private review = new AccountClaimReviewService();

  listPending = asyncHandler(async (_req: Request, res: Response) => {
    res.json({ success: true, data: await this.review.listPending() });
  });

  approve = asyncHandler(async (req: Request, res: Response) => {
    await this.review.approve(actor(req), userIdOf(req));
    res.json({ success: true, message: 'Contul a fost activat.' });
  });

  reject = asyncHandler(async (req: Request, res: Response) => {
    await this.review.reject(actor(req), userIdOf(req));
    res.json({ success: true, message: 'Cererea a fost respinsă.' });
  });
}
