import { Response } from 'express';
import { AuthenticatedRequest } from '../types';
import { MemberProfileService, UpdateProfileData } from '../services/MemberProfileService';
import { asyncHandler } from '../middleware/errorHandler';
import { hasPermission } from '../access/checks';

export class MemberProfileController {
  private memberProfileService: MemberProfileService;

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
