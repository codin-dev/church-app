import type { AuthenticatedRequest } from '../types';
import { mapChanges } from '../services/MapChanges';
import { asyncHandler } from '../middleware/errorHandler';
import { CommunityMapService } from '../services/CommunityMapService';

export class CommunityMapController {
  private readonly service = new CommunityMapService();

  overview = asyncHandler(async (_req, res) => {
    res.json({ success: true, data: await this.service.overview() });
  });

  changes = asyncHandler(async (req, res) => {
    const data = await mapChanges.wait(req.query.since, res);
    if (!res.destroyed) res.json({ success: true, data });
  });

  points = asyncHandler(async (req, res) => {
    const filters = req.method === 'POST' ? req.body : undefined;
    res.json({ success: true, data: await this.service.points(filters) });
  });

  occupants = asyncHandler(async (req, res) => {
    const filters = req.method === 'POST' ? req.body : undefined;
    res.json({ success: true, data: await this.service.occupants(Number(req.params.id), filters) });
  });

  densityAddresses = asyncHandler(async (req, res) => {
    const { x, y, ...filters } = req.body;
    res.json({ success: true, data: await this.service.densityAddresses({ x, y }, filters) });
  });

  nearby = asyncHandler(async (req, res) => {
    const { memberId, radius } = req.body;
    res.json({ success: true, data: await this.service.nearby(memberId, radius) });
  });

  confirmChurchLocation = asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { latitude, longitude } = req.body;
    await this.service.confirmChurchLocation({ latitude, longitude }, req.user!.id);
    res.sendStatus(204);
  });

  pins = asyncHandler(async (_req, res) => {
    res.json({ success: true, data: await this.service.pins() });
  });

  search = asyncHandler(async (req, res) => {
    res.json({ success: true, data: await this.service.search(req.body.name) });
  });

  details = asyncHandler(async (req, res) => {
    res.json({ success: true, data: await this.service.details(Number(req.params.id)) });
  });
}
