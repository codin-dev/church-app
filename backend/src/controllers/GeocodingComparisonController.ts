import { asyncHandler } from '../middleware/errorHandler';
import { GeocodingComparisonService } from '../services/GeocodingComparisonService';
import type { AuthenticatedRequest } from '../types';

export class GeocodingComparisonController {
  private readonly service = new GeocodingComparisonService();

  preview = asyncHandler(async (req, res) => {
    res.json({ success: true, data: await this.service.preview(req.body.ids) });
  });

  enqueue = asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { ids, members, addresses, externalRequests, sources } = req.body;
    const id = await this.service.enqueue(req.user!.id, ids, { members, addresses, externalRequests, sources });
    res.status(202).json({ success: true, data: { id } });
  });

  latest = asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json({ success: true, data: { id: await this.service.latest(req.user!.id) } });
  });

  results = asyncHandler(async (req: AuthenticatedRequest, res) => {
    const data = await this.service.results(req.user!.id, String(req.params.batchId), req.body.page);
    res.json({ success: true, data });
  });

  apply = asyncHandler(async (req: AuthenticatedRequest, res) => {
    await this.service.apply(req.user!.id, String(req.params.jobId), req.body.source, req.body.version);
    res.sendStatus(204);
  });
}
