import { ISMSProvider, ConsoleConfig } from '../../types/sms';
import { Logger } from '../logger';

const logger = new Logger('ConsoleProvider');

/**
 * Console SMS Provider (Development Mode)
 * Logs SMS messages to console instead of sending them
 */
export class ConsoleProvider implements ISMSProvider {
  constructor(_config: ConsoleConfig) {
    // Config not used for console provider, but kept for interface consistency
  }

  /**
   * Console provider is always configured (no credentials needed)
   */
  isConfigured(): boolean {
    return true;
  }

  /**
   * Log verification code to console instead of sending SMS
   */
  async sendVerificationCode(phoneNumber: string, code: string, body?: string): Promise<boolean> {
    logger.info('CONSOLE MODE: SMS verification code', { phoneNumber, code, body });
    console.log(`\n📱 SMS VERIFICATION CODE for ${phoneNumber}: ${code}\n`);
    return true;
  }

  async sendMessage(phoneNumber: string, message: string): Promise<boolean> {
    logger.info('CONSOLE MODE: SMS message', { phoneNumber, message });
    console.log(`\n📱 SMS for ${phoneNumber}: ${message}\n`);
    return true;
  }

  /**
   * Test connection always succeeds for console provider
   */
  async testConnection(): Promise<{ success: boolean; message: string }> {
    return { success: true, message: 'Console provider ready (development mode)' };
  }
}
