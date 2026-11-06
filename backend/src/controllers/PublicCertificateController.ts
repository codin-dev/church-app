import { Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { PublicCertificateRequestService } from '../services/PublicCertificateRequestService';

export class PublicCertificateController {
  private service = new PublicCertificateRequestService();

  sendVerificationCode = asyncHandler(async (req: Request, res: Response) => {
    const { challengeId, reused, resent } = await this.service.sendVerificationCode(
      req.body.channel,
      req.body.contact,
      req.ip || 'unknown',
      req.body.purpose === 'account_claim' ? 'account_claim' : 'certificate'
    );
    res.json({
      success: true,
      message: 'Dacă datele sunt corecte, codul de verificare va ajunge în câteva momente.',
      data: { challengeId, reused, resent },
    });
  });

  verifyCode = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.service.verifyCode(req.body.challengeId, req.body.code);
    res.json({ success: true, message: 'Datele de contact au fost verificate.', data });
  });

  getSchoolPrefill = asyncHandler(async (req: Request, res: Response) => {
    const data = await this.service.getSchoolPrefill(req.body.verificationToken, req.body.childName);
    res.json({ success: true, data });
  });

  submitRequest = asyncHandler(async (req: Request, res: Response) => {
    const requests = await this.service.submitRequest(req.body);
    res.status(201).json({
      success: true,
      message: requests.length > 1
        ? 'Cererile au fost trimise. Echipa bisericii va verifica datele și vă va contacta.'
        : 'Cererea a fost trimisă. Echipa bisericii va verifica datele și vă va contacta.',
      data: { reference: requests[0].id, references: requests.map(request => request.id) },
    });
  });
}
