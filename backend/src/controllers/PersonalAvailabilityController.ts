import { PersonalAvailabilityService } from '../services/PersonalAvailabilityService';
import { asyncHandler } from '../middleware/errorHandler';
import type { AuthenticatedRequest } from '../types';
import type { ScheduleKind } from '../repositories/PersonalAvailabilityRepository';

export class PersonalAvailabilityController {
  constructor(private service = new PersonalAvailabilityService()) {}

  list = asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json({success:true,data:await this.service.list(req.user!.id)});
  });
  add = asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.status(201).json({success:true,data:await this.service.add(req.user!.id,req.body?.start,req.body?.end)});
  });
  remove = asyncHandler(async (req: AuthenticatedRequest, res) => {
    await this.service.remove(req.user!.id,Number(req.params.id));
    res.json({success:true});
  });
  coordinator = (kind: ScheduleKind) => asyncHandler(async (_req,res) => {
    res.json({success:true,data:await this.service.coordinator(kind)});
  });
  setCoordinator = (kind: ScheduleKind) => asyncHandler(async (req,res) => {
    res.json({success:true,data:await this.service.setCoordinator(kind,req.body?.id)});
  });
}
