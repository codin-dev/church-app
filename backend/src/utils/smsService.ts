import { ISMSProvider, SMSSettings, isTwilioConfig, isSMSOConfig } from '../types/sms';
import { ConsoleProvider } from './providers/ConsoleProvider';
import { TwilioProvider } from './providers/TwilioProvider';
import { SMSOProvider } from './providers/SMSOProvider';
import { SmsSettingsRepository } from '../repositories/SmsSettingsRepository';
import { Logger } from './logger';

const logger = new Logger('SMSService');

export class SMSService {
  private provider: ISMSProvider | null = null;
  private repository: SmsSettingsRepository;
  private isInitialized: boolean = false;

  constructor() {
    this.repository = new SmsSettingsRepository();
  }

  /**
   * Initialize SMS service by loading active provider from database
   * Uses the console provider only during explicit development mode
   */
  private async initialize(): Promise<void> {
    if (this.isInitialized) {
      return;
    }

    try {
      const activeSettings = await this.repository.getActiveProvider();

      if (activeSettings) {
        this.provider = this.createProvider(activeSettings);
        logger.info('SMS provider initialized from database', {
          provider: activeSettings.provider,
        });
      } else {
        this.provider = process.env.NODE_ENV === 'development'
          ? new ConsoleProvider({})
          : null;
        logger.warn('No active SMS provider in database');
      }
    } catch (error) {
      logger.error('Failed to load SMS provider from database', error as Error);
      this.provider = process.env.NODE_ENV === 'development'
        ? new ConsoleProvider({})
        : null;
    }

    this.isInitialized = true;
  }

  /**
   * Create provider instance based on settings
   * Factory method for provider instantiation
   */
  private createProvider(settings: SMSSettings): ISMSProvider {
    switch (settings.provider) {
      case 'console':
        if (process.env.NODE_ENV !== 'development') {
          throw new Error('Console SMS provider is only available in development');
        }
        return new ConsoleProvider({});

      case 'twilio':
        if (isTwilioConfig(settings.config)) {
          return new TwilioProvider(settings.config);
        }
        throw new Error('Invalid Twilio configuration');

      case 'smso':
        if (isSMSOConfig(settings.config)) {
          return new SMSOProvider(settings.config);
        }
        throw new Error('Invalid SMSO configuration');

      default:
        throw new Error(`Unsupported SMS provider: ${settings.provider}`);
    }
  }

  /**
   * Reload provider from database
   * Useful after changing provider settings
   */
  async reloadProvider(): Promise<void> {
    this.isInitialized = false;
    await this.initialize();
  }

  /**
   * Send verification code via SMS
   */
  async sendVerificationCode(phoneNumber: string, code: string, body?: string): Promise<boolean> {
    await this.initialize();

    if (!this.provider) {
      logger.error('SMS provider not initialized');
      return false;
    }

    if (!this.provider.isConfigured()) {
      logger.warn('SMS provider not properly configured');
      if (process.env.NODE_ENV !== 'development') return false;
      const consoleProvider = new ConsoleProvider({});
      return await consoleProvider.sendVerificationCode(phoneNumber, code, body);
    }

    try {
      return await this.provider.sendVerificationCode(phoneNumber, code, body);
    } catch (error) {
      logger.error('Failed to send verification code', error as Error);
      return false;
    }
  }

  /** True when sendMessage can deliver: a configured provider, or the console in development. */
  async isReady(): Promise<boolean> {
    await this.initialize();
    if (process.env.NODE_ENV === 'development') return true;
    return !!this.provider && this.provider.isConfigured();
  }

  async sendMessage(phoneNumber: string, message: string): Promise<boolean> {
    await this.initialize();
    if (!this.provider) return false;
    if (!this.provider.isConfigured()) {
      return process.env.NODE_ENV === 'development'
        ? new ConsoleProvider({}).sendMessage(phoneNumber, message)
        : false;
    }
    try {
      return await this.provider.sendMessage(phoneNumber, message);
    } catch (error) {
      logger.error('Failed to send SMS message', error as Error);
      return false;
    }
  }

  /**
   * Generate 6-digit verification code
   */
  generateVerificationCode(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  /**
   * Validate phone number format
   * Basic validation - should start with + and contain 10-15 digits
   */
  isValidPhoneNumber(phoneNumber: string): boolean {
    const phoneRegex = /^\+[1-9]\d{9,14}$/;
    return phoneRegex.test(phoneNumber);
  }

  /**
   * Get current provider instance (for testing/advanced usage)
   */
  async getCurrentProvider(): Promise<ISMSProvider | null> {
    await this.initialize();
    return this.provider;
  }
}

export const smsService = new SMSService();
