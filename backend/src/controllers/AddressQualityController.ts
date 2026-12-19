import { asyncHandler } from '../middleware/errorHandler';
import { AddressQualityService } from '../services/AddressQualityService';
import type { AuthenticatedRequest } from '../types';

export class AddressQualityController {
  private service = new AddressQualityService();

  list = asyncHandler(async (req, res) => {
    const { search, category, page } = req.body ?? {};
    res.json({ success: true, data: await this.service.list(search, category, page) });
  });

  edit = asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { version, address } = req.body;
    await this.service.save(Number(req.params.id), req.user!.id, version, { address });
    res.sendStatus(204);
  });

  confirm = asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { version, latitude, longitude } = req.body;
    await this.service.save(Number(req.params.id), req.user!.id, version, { latitude, longitude });
    res.sendStatus(204);
  });
}
