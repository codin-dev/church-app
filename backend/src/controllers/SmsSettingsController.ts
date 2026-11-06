import { Response } from 'express';
import { SmsSettingsService } from '../services/SmsSettingsService';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { redactSmsSettings } from '../services/smsSecrets';
import { CreateSMSSettingsDTO, UpdateSMSSettingsDTO, SMSProviderType } from '../types/sms';

export class SmsSettingsController {
  private service: SmsSettingsService;

  constructor() {
    this.service = new SmsSettingsService();
  }

  /**
   * GET /api/v1/sms-settings
   * Get all SMS provider configurations
   */
  getAll = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const providers = await this.service.getAllProviders();

    res.json({
      success: true,
      data: providers.map(redactSmsSettings),
    });
  });

  /**
   * GET /api/v1/sms-settings/active
   * Get currently active SMS provider
   */
  getActive = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const activeProvider = await this.service.getActiveProvider();

    res.json({
      success: true,
      data: activeProvider ? redactSmsSettings(activeProvider) : null,
    });
  });

  /**
   * GET /api/v1/sms-settings/:id
   * Get SMS provider by ID
   */
  getById = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const id = parseInt(req.params.id);
    const provider = await this.service.getProviderById(id);

    res.json({
      success: true,
      data: redactSmsSettings(provider),
    });
  });

  /**
   * POST /api/v1/sms-settings
   * Create new SMS provider configuration
   */
  create = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;
    const data: CreateSMSSettingsDTO = req.body;

    const provider = await this.service.createProvider(data, userId);

    res.status(201).json({
      success: true,
      message: 'Configurație SMS creată cu succes',
      data: redactSmsSettings(provider),
    });
  });

  /**
   * PUT /api/v1/sms-settings/:id
   * Update SMS provider configuration
   */
  update = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const id = parseInt(req.params.id);
    const userId = req.user!.id;
    const data: UpdateSMSSettingsDTO = req.body;

    const provider = await this.service.updateProvider(id, data, userId);

    res.json({
      success: true,
      message: 'Configurație SMS actualizată cu succes',
      data: redactSmsSettings(provider),
    });
  });

  /**
   * PUT /api/v1/sms-settings/:id/activate
   * Activate a specific provider (deactivates others)
   */
  activate = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const id = parseInt(req.params.id);
    const userId = req.user!.id;

    const provider = await this.service.activateProvider(id, userId);

    res.json({
      success: true,
      message: `Provider ${provider.provider} activat cu succes`,
      data: redactSmsSettings(provider),
    });
  });

  /**
   * DELETE /api/v1/sms-settings/:id
   * Delete SMS provider configuration
   */
  delete = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const id = parseInt(req.params.id);

    await this.service.deleteProvider(id);

    res.json({
      success: true,
      message: 'Configurație SMS ștearsă cu succes',
    });
  });

  /**
   * POST /api/v1/sms-settings/test
   * Test connection to SMS provider
   */
  testConnection = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { provider, config } = req.body as { provider: SMSProviderType; config: any };

    const result = await this.service.testConnection(provider, config);

    res.json({
      success: result.success,
      message: result.message,
    });
  });

  /**
   * GET /api/v1/sms-settings/balance
   * Get SMSO balance (only if SMSO is active)
   */
  getBalance = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const balance = await this.service.getSMSOBalance();

    res.json({
      success: true,
      data: balance,
    });
  });

  /**
   * GET /api/v1/sms-settings/senders
   * GET /api/v1/sms-settings/:id/senders
   * Get SMSO senders list
   */
  getSenders = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const providerId = req.params.id ? parseInt(req.params.id) : undefined;
    const senders = await this.service.getSMSOSenders(providerId);

    res.json({
      success: true,
      data: senders,
    });
  });
}
