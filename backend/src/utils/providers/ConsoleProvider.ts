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
  async sendVerificationCode(_phoneNumber: string, code: string, _body?: string): Promise<boolean> {
    if (process.env.NODE_ENV !== 'development') return false;
    logger.info('CONSOLE MODE: SMS verification code');
    console.log('SMS verification %s', JSON.stringify({ code }));
    return true;
  }

  async sendMessage(_phoneNumber: string, message: string): Promise<boolean> {
    if (process.env.NODE_ENV !== 'development') return false;
    logger.info('CONSOLE MODE: SMS message');
    console.log('SMS %s', JSON.stringify({ message }).replace(/[\u2028\u2029]/g, ' '));
    return true;
  }

  /**
   * Test connection always succeeds for console provider
   */
  async testConnection(): Promise<{ success: boolean; message: string }> {
    return { success: true, message: 'Console provider ready (development mode)' };
  }
}
