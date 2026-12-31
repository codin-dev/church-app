import { Response } from 'express';
import { AuthenticatedRequest } from '../types';
import { asyncHandler } from '../middleware/errorHandler';
import { CommunicationService } from '../services/CommunicationService';

export class CommunicationController {
  private communicationService: CommunicationService;

  constructor() {
    this.communicationService = new CommunicationService();
  }

  getEmailRecipients = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { filters = {}, offset = 0 } = req.body;
    const recipients = await this.communicationService.getEmailRecipients({
      gender: filters.gender,
      isRegistered: filters.isRegistered === undefined
        ? undefined
        : filters.isRegistered,
      minAge: filters.minAge,
      maxAge: filters.maxAge,
      offset,
    });
    res.json({ success: true, data: recipients });
  });

  sendBulkEmail = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { memberIds, subject, message, filters = {} } = req.body;
    const result = await this.communicationService.sendBulkEmail(
      memberIds,
      subject,
      message,
      filters,
      req.user!.id
    );

    res.json({
      success: true,
      message: 'Mesajele au fost puse în coadă.',
      data: result,
    });
  });

  getPushRecipientCount = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { filters = {} } = req.body;
    const count = await this.communicationService.countPushRecipients(filters);
    res.json({ success: true, data: { count } });
  });

  sendBulkPush = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { title, message, filters = {} } = req.body;
    const result = await this.communicationService.sendBulkPush(title, message, filters, req.user!.id);
    res.json({ success: true, message: 'Notificările au fost puse în coadă.', data: result });
  });
}
