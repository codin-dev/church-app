import { hasPermission } from '../access/checks';
import { asyncHandler } from '../middleware/errorHandler';
import { ChurchTimelineService } from '../services/ChurchTimelineService';
import type { AuthenticatedRequest } from '../types';

function accessFor(req: AuthenticatedRequest) {
  return {
    membership: hasPermission(req.user!, 'view_members'),
    eventRegister: hasPermission(req.user!, 'view_events'),
  };
}

export class ChurchTimelineController {
  private readonly service = new ChurchTimelineService();

  years = asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json({ success: true, data: await this.service.years(accessFor(req)) });
  });

  year = asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json({ success: true, data: await this.service.year(Number(req.params.year), accessFor(req)) });
  });

  undated = asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json({ success: true, data: await this.service.undated(Number(req.query.page ?? 1), accessFor(req)) });
  });
}
