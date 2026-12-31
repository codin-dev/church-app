import { refusedBeforeSend } from '../deliveryError';
import twilio, { Twilio } from 'twilio';
import { ISMSProvider, TwilioConfig } from '../../types/sms';
import { Logger } from '../logger';

const logger = new Logger('TwilioProvider');

/**
 * Twilio SMS Provider Implementation
 * Documentation: https://www.twilio.com/docs/sms
 */
export class TwilioProvider implements ISMSProvider {
  private client: Twilio;

  constructor(private config: TwilioConfig) {
    this.client = twilio(config.accountSid, config.authToken, { timeout: 30000 });
  }

  /**
   * Check if provider is properly configured
   */
  isConfigured(): boolean {
    return !!(
      this.config.accountSid &&
      this.config.authToken &&
      this.config.phoneNumber
    );
  }

  /**
   * Send verification code via SMS using Twilio
   */
  async sendVerificationCode(phoneNumber: string, code: string, body?: string): Promise<boolean> {
    if (!this.isConfigured()) {
      logger.error('Twilio provider not configured');
      return false;
    }

    try {
      await this.client.messages.create({
        body: body ?? `Codul tau de verificare este: ${code}. Valabil 10 minute.`,
        from: this.config.phoneNumber,
        to: phoneNumber,
      });

      return true;
    } catch (error) {
      const status = (error as { status?: number })?.status;
      if (refusedBeforeSend(error) || (status && [400, 401, 402, 403, 404, 422, 429].includes(status))) return false;
      throw new Error('Unconfirmed SMS submission');
    }
  }

  async sendMessage(phoneNumber: string, message: string): Promise<boolean> {
    if (!this.isConfigured()) return false;
    try {
      await this.client.messages.create({
        body: message,
        from: this.config.phoneNumber,
        to: phoneNumber,
      });
      return true;
    } catch (error) {
      const status = (error as { status?: number })?.status;
      if (refusedBeforeSend(error) || (status && [400, 401, 402, 403, 404, 422, 429].includes(status))) return false;
      throw new Error('Unconfirmed SMS submission');
    }
  }

  /**
   * Test connection to Twilio API
   * Attempts to fetch account info to verify credentials
   */
  async testConnection(): Promise<{ success: boolean; message: string }> {
    if (!this.isConfigured()) {
      return {
        success: false,
        message: 'Twilio provider not configured (missing account SID, auth token, or phone number)',
      };
    }

    try {
      // Attempt to fetch account info to verify credentials
      await this.client.api.accounts(this.config.accountSid).fetch();
      return { success: true, message: 'Connection to Twilio API successful' };
    } catch (error: any) {
      return {
        success: false,
        message: error.message || 'Failed to connect to Twilio API',
      };
    }
  }
}
