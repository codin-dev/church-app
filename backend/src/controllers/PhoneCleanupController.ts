import { Response } from 'express';
import { AuthenticatedRequest } from '../types';
import { asyncHandler } from '../middleware/errorHandler';
import { PhoneCleanupService } from '../services/PhoneCleanupService';

export class PhoneCleanupController {
  private service: PhoneCleanupService;

  constructor() {
    this.service = new PhoneCleanupService();
  }

  /**
   * GET /api/v1/phone-cleanup/invalid
   * Get all members with invalid phone numbers
   */
  getInvalidPhones = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const members = await this.service.getMembersWithInvalidPhones();

    res.json({
      success: true,
      data: members,
    });
  });

  /**
   * POST /api/v1/phone-cleanup/fix
   * Fix phone numbers for selected members
   * Body: { memberIds: number[] }
   */
  fixPhoneNumbers = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { memberIds } = req.body as { memberIds: number[] };
    const userId = req.user!.id;

    const result = await this.service.fixPhoneNumbers(memberIds, userId);

    res.json({
      success: true,
      message: `${result.fixed} numere corecte, ${result.failed} erori`,
      data: result,
    });
  });
}
