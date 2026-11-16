import { Request, Response } from 'express';
import { AccountClaimService } from '../services/AccountClaimService';
import { asyncHandler } from '../middleware/errorHandler';

export class AccountClaimController {
  private accountClaimService: AccountClaimService;

  constructor() {
    this.accountClaimService = new AccountClaimService();
  }

  createFromVerifiedContact = asyncHandler(
    async (req: Request, res: Response) => {
      const { verificationToken, password, gdprConsent, email } = req.body;
      const ipAddress = (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() ||
                        req.socket.remoteAddress ||
                        'unknown';
      const result = await this.accountClaimService.createAccountFromVerifiedContact(
        verificationToken,
        password,
        gdprConsent ? { ...gdprConsent, ipAddress } : undefined,
        typeof email === 'string' ? email : undefined
      );

      res.status(201).json({
        success: true,
        message: 'Cererea de activare a fost trimisă. Vei putea intra în cont după ce secretarul bisericii o aprobă.',
        data: result,
      });
    }
  );

  checkClaimEligibility = asyncHandler(
    async (req: Request, res: Response) => {
      const { name, needsEmail } = await this.accountClaimService.checkClaimEligibility(req.body.verificationToken);
      res.json({
        success: true,
        message: 'Datele de contact sunt asociate unui membru activ.',
        data: { eligible: true, name, needsEmail },
      });
    }
  );
}
