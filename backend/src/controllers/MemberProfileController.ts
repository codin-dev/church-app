import { Response } from 'express';
import { AuthenticatedRequest } from '../types';
import { MemberProfileService, UpdateProfileData } from '../services/MemberProfileService';
import { asyncHandler } from '../middleware/errorHandler';
import { hasPermission } from '../access/checks';
import { MySchedulesService } from '../services/mySchedules';

export class MemberProfileController {
  private memberProfileService: MemberProfileService;
  private mySchedules = new MySchedulesService();

  constructor() {
    this.memberProfileService = new MemberProfileService();
  }

  getProfile = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;

    const profile = await this.memberProfileService.getProfileByUserId(userId);

    res.json({
      success: true,
      message: 'Profil încărcat cu succes',
      data: profile,
    });
  });

  /** The caller's own upcoming dates in published schedules (read-only, own data only). */
  getMySchedules = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.mySchedules.list(req.user!.id) });
  });

  getCertificateChildNames = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const children = await this.memberProfileService.getCertificateChildren(
      req.user!.id,
      Number(req.params.memberId),
      hasPermission(req.user!, 'view_members')
    );

    res.json({
      success: true,
      data: children,
    });
  });

  updateProfile = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;
    const updateData: UpdateProfileData = req.body;

    await this.memberProfileService.updateProfile(userId, updateData);

    res.json({
      success: true,
      message: 'Profil actualizat cu succes',
    });
  });
}
