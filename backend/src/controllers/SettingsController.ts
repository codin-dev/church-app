import { queue } from '../repositories/NotificationQueueRepository';
import { ApprovalAlertSettings } from '../services/ApprovalAlertSettings';
import { Response } from 'express';
import { SettingsService } from '../services/SettingsService';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { EmailSettingsService } from '../services/EmailSettingsService';
import { EmailService } from '../services/EmailService';
import { ChurchLogoService } from '../services/ChurchLogoService';
import { ValidationError } from '../utils/errors';
import { redactSettings } from '../services/settingsKeys';

export class SettingsController {
  private settingsService: SettingsService;
  private emailSettingsService: EmailSettingsService;
  private emailService: EmailService;
  private logoService: ChurchLogoService;

  constructor() {
    this.settingsService = new SettingsService();
    this.emailSettingsService = new EmailSettingsService();
    this.emailService = new EmailService();
    this.logoService = new ChurchLogoService();
  }

  private alerts = new ApprovalAlertSettings();

  getQueue = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: { ...await queue.counts(), review: await queue.review() } });
  });

  resolveDelivery = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { token, decision } = req.body ?? {};
    if (typeof token !== 'string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(token)
      || !['confirmed_rejected', 'close'].includes(decision)) {
      throw new ValidationError('Confirmarea este invalidă.');
    }
    if (!await queue.resolve(token, decision === 'confirmed_rejected')) {
      throw new ValidationError('Starea s-a schimbat. Actualizați lista.');
    }
    res.json({ success: true });
  });

  getAlerts = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.alerts.describe() });
  });

  saveAlerts = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, data: await this.alerts.save(req.body, req.user!.id) });
  });

  getSettings = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const settings = await this.settingsService.getSettings();

      res.json({
        success: true,
        data: redactSettings(settings),
      });
    }
  );

  updateSettings = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const userId = req.user!.id;
      const settings = req.body;

      const updatedSettings = await this.settingsService.updateSettings(
        settings,
        userId
      );

      res.json({
        success: true,
        message: 'Setările au fost actualizate cu succes',
        data: redactSettings(updatedSettings),
      });
    }
  );

  uploadLogo = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.file) throw new ValidationError('Alegeți o imagine pentru siglă');
      await this.logoService.save(req.file.buffer);
      await this.settingsService.writeSettings({ church_logo_version: String(Date.now()) }, req.user!.id);
      const identity = await this.settingsService.getChurchIdentity();
      res.json({ success: true, message: 'Sigla a fost salvată', data: identity });
    }
  );

  deleteLogo = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      await this.logoService.remove();
      await this.settingsService.writeSettings({ church_logo_version: '' }, req.user!.id);
      const identity = await this.settingsService.getChurchIdentity();
      res.json({ success: true, message: 'Sigla a fost ștearsă', data: identity });
    }
  );

  getEmailSettings = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const settings = await this.emailSettingsService.getPublicSettings();
      res.json({ success: true, data: settings });
    }
  );

  updateEmailSettings = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const settings = await this.emailSettingsService.save(req.body, req.user!.id);
      res.json({
        success: true,
        message: 'Setările Gmail au fost salvate.',
        data: settings,
      });
    }
  );

  testEmailSettings = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        await this.emailService.testConnection(req.body.recipient);
        res.json({
          success: true,
          message: `Conexiunea a fost verificată. Mesajul de test a fost trimis la ${req.body.recipient}.`,
        });
      } catch {
        res.status(400).json({
          success: false,
          message: 'Testul a eșuat. Verificați setările Gmail și parola de aplicație.',
        });
      }
    }
  );
}
