import { formatted, readRules } from '../services/notifications/rules';
import { Request, Response } from 'express';
import { AuthenticatedRequest } from '../types';
import { asyncHandler } from '../middleware/errorHandler';
import { PushService } from '../services/PushService';

export class PushController {
  private pushService = new PushService();

  /** GET /api/v1/push/public-key — null when the server has no VAPID keys (push off). */
  getPublicKey = asyncHandler(async (_req: Request, res: Response) => {
    res.json({ success: true, data: { publicKey: this.pushService.getPublicKey() } });
  });

  /** POST /api/v1/push/subscriptions — saves this device for the signed-in user. */
  subscribe = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await this.pushService.subscribe(req.user!.id, req.body, req.get('user-agent'));
    res.status(201).json({ success: true, message: 'Notificările au fost activate.' });
  });

  /** POST /api/v1/push/subscriptions/remove — forgets this device. */
  unsubscribe = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    await this.pushService.unsubscribe(req.user!.id, req.body.endpoint);
    res.json({ success: true, message: 'Notificările au fost oprite.' });
  });

  /** POST /api/v1/push/test — sends a test notification to the signed-in user's devices. */
  sendTest = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const template = formatted((await readRules()).rules, 'testPush');
    const result = await this.pushService.sendToUsers([req.user!.id], {
      title: template.title,
      body: template.body,
      url: '/dashboard/profile',
      tag: 'push-test',
    });
    res.json({ success: true, data: result });
  });
}
