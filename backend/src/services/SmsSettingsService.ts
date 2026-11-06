import { SmsSettingsRepository } from '../repositories/SmsSettingsRepository';
import { mergeSmsSecrets } from './smsSecrets';
import {
  SMSSettings,
  SMSProviderType,
  SMSProviderConfig,
  CreateSMSSettingsDTO,
  UpdateSMSSettingsDTO,
  isTwilioConfig,
  isSMSOConfig,
  isConsoleConfig,
} from '../types/sms';
import { TwilioProvider } from '../utils/providers/TwilioProvider';
import { SMSOProvider } from '../utils/providers/SMSOProvider';
import { ConsoleProvider } from '../utils/providers/ConsoleProvider';
import { smsService } from '../utils/smsService';
import { ValidationError, NotFoundError } from '../utils/errors';
import { Logger } from '../utils/logger';

const logger = new Logger('SmsSettingsService');

export class SmsSettingsService {
  private repository: SmsSettingsRepository;

  constructor() {
    this.repository = new SmsSettingsRepository();
  }

  /**
   * Get all SMS provider configurations
   */
  async getAllProviders(): Promise<SMSSettings[]> {
    return await this.repository.findAll();
  }

  /**
   * Get active SMS provider
   */
  async getActiveProvider(): Promise<SMSSettings | null> {
    return await this.repository.getActiveProvider();
  }

  /**
   * Get provider by ID
   */
  async getProviderById(id: number): Promise<SMSSettings> {
    const provider = await this.repository.findById(id);
    if (!provider) {
      throw new NotFoundError('SMS provider configuration not found');
    }
    return provider;
  }

  /**
   * Get provider by type
   */
  async getProviderByType(provider: SMSProviderType): Promise<SMSSettings | null> {
    return await this.repository.findByProvider(provider);
  }

  /**
   * Create new SMS provider configuration
   */
  async createProvider(data: CreateSMSSettingsDTO, userId?: number): Promise<SMSSettings> {
    // Validate config structure
    this.validateConfig(data.provider, data.config);

    // Check if provider already exists
    const existing = await this.repository.findByProvider(data.provider);
    if (existing) {
      throw new ValidationError(`Provider '${data.provider}' already exists. Use update instead.`);
    }

    return await this.repository.create(data.provider, mergeSmsSecrets(null, data.config), userId);
  }

  /**
   * Update SMS provider configuration
   */
  async updateProvider(id: number, data: UpdateSMSSettingsDTO, userId?: number): Promise<SMSSettings> {
    const existing = await this.getProviderById(id);

    const updatedConfig = data.config ? mergeSmsSecrets(existing.config, data.config) : existing.config;

    // Validate new config
    this.validateConfig(existing.provider, updatedConfig);

    return await this.repository.update(id, updatedConfig, userId);
  }

  /**
   * Activate a provider
   * Tests connection before activating (with timeout protection)
   */
  async activateProvider(id: number, userId?: number): Promise<SMSSettings> {
    const provider = await this.getProviderById(id);

    // Test connection before activating (except console)
    if (provider.provider !== 'console') {
      logger.info('Testing connection before activation', { provider: provider.provider });

      try {
        // Add timeout protection (max 8 seconds)
        const timeoutPromise = new Promise<{ success: boolean; message: string }>((_, reject) => {
          setTimeout(() => reject(new Error('Connection test timeout after 8 seconds')), 8000);
        });

        const testPromise = this.testConnection(provider.provider, provider.config);
        const testResult = await Promise.race([testPromise, timeoutPromise]);

        if (!testResult.success) {
          logger.warn('Connection test failed', { message: testResult.message });
          throw new ValidationError(`Cannot activate provider: ${testResult.message}`);
        }

        logger.info('Connection test successful');
      } catch (error: any) {
        logger.error('Connection test error', error);
        throw new ValidationError(`Cannot activate provider: ${error.message}`);
      }
    }

    // Activate provider
    const activated = await this.repository.activate(id, userId);

    // Reload SMS service to use new provider
    await smsService.reloadProvider();

    logger.info('Provider activated and SMS service reloaded', {
      provider: activated.provider,
      userId,
    });

    return activated;
  }

  /**
   * Delete provider configuration
   */
  async deleteProvider(id: number): Promise<void> {
    await this.repository.delete(id);
  }

  /**
   * Test connection to provider
   */
  async testConnection(
    provider: SMSProviderType,
    config: SMSProviderConfig
  ): Promise<{ success: boolean; message: string }> {
    // The form never holds the saved secrets, so a blank one means "use the saved one"
    const saved = await this.repository.findByProvider(provider);
    config = mergeSmsSecrets(saved?.config, config);
    this.validateConfig(provider, config);

    try {
      switch (provider) {
        case 'console':
          const consoleProvider = new ConsoleProvider({});
          return await consoleProvider.testConnection();

        case 'twilio':
          if (!isTwilioConfig(config)) {
            return { success: false, message: 'Invalid Twilio configuration' };
          }
          const twilioProvider = new TwilioProvider(config);
          return await twilioProvider.testConnection();

        case 'smso':
          if (!isSMSOConfig(config)) {
            return { success: false, message: 'Invalid SMSO configuration' };
          }
          const smsoProvider = new SMSOProvider(config);
          return await smsoProvider.testConnection();

        default:
          return { success: false, message: 'Unknown provider type' };
      }
    } catch (error: any) {
      logger.error('Connection test failed', error);
      return { success: false, message: error.message || 'Connection test failed' };
    }
  }

  /**
   * Get SMSO balance (only if SMSO is active provider)
   */
  async getSMSOBalance(): Promise<{ credit: number }> {
    const activeProvider = await this.getActiveProvider();

    if (!activeProvider || activeProvider.provider !== 'smso') {
      throw new ValidationError('SMSO is not the active provider');
    }

    if (!isSMSOConfig(activeProvider.config)) {
      throw new ValidationError('Invalid SMSO configuration');
    }

    const smsoProvider = new SMSOProvider(activeProvider.config);
    return await smsoProvider.checkBalance();
  }

  /**
   * Get SMSO senders (works with any SMSO config, active or not)
   */
  async getSMSOSenders(providerId?: number): Promise<Array<{ id: string; name: string; pricePerMessage: number }>> {
    let config: SMSProviderConfig;

    if (providerId) {
      // Get specific provider config
      const provider = await this.getProviderById(providerId);
      if (provider.provider !== 'smso') {
        throw new ValidationError('Provider is not SMSO');
      }
      config = provider.config;
    } else {
      // Get active SMSO provider
      const activeProvider = await this.getActiveProvider();
      if (!activeProvider || activeProvider.provider !== 'smso') {
        throw new ValidationError('SMSO is not the active provider');
      }
      config = activeProvider.config;
    }

    if (!isSMSOConfig(config)) {
      throw new ValidationError('Invalid SMSO configuration');
    }

    const smsoProvider = new SMSOProvider(config);
    return await smsoProvider.getSenders();
  }

  /**
   * Validate provider configuration structure
   */
  private validateConfig(provider: SMSProviderType, config: SMSProviderConfig): void {
    switch (provider) {
      case 'console':
        if (!isConsoleConfig(config)) {
          throw new ValidationError('Invalid console configuration');
        }
        break;

      case 'twilio':
        if (!isTwilioConfig(config)) {
          throw new ValidationError('Invalid Twilio configuration. Required: accountSid, authToken, phoneNumber');
        }
        if (!config.accountSid || !config.authToken || !config.phoneNumber) {
          throw new ValidationError('All Twilio fields are required');
        }
        break;

      case 'smso':
        if (!isSMSOConfig(config)) {
          throw new ValidationError('Invalid SMSO configuration. Required: apiKey, senderId');
        }
        if (!config.apiKey || !config.senderId) {
          throw new ValidationError('All SMSO fields are required');
        }
        break;

      default:
        throw new ValidationError(`Unknown provider type: ${provider}`);
    }
  }
}
