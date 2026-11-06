import { Response } from 'express';
import { DashboardService } from '../services/DashboardService';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';

export class DashboardController {
  private dashboardService: DashboardService;

  constructor() {
    this.dashboardService = new DashboardService();
  }

  getStatistics = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const stats = await this.dashboardService.getStatistics();

      res.json({
        success: true,
        data: stats,
      });
    }
  );

  getRecentActivity = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const limit = parseInt(req.query.limit as string) || 10;
      const activity = await this.dashboardService.getRecentActivity(limit);

      res.json({
        success: true,
        data: activity,
      });
    }
  );
}
