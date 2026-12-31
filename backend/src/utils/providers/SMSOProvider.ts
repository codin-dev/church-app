import { refusedBeforeSend } from '../deliveryError';
import axios, { AxiosInstance } from 'axios';
import {
  ISMSOProvider,
  SMSOConfig,
  SMSOSendResponse,
  SMSOBalanceResponse,
  SMSOSender,
  SMSOErrorResponse,
} from '../../types/sms';
import { Logger } from '../logger';

const logger = new Logger('SMSOProvider');

/**
 * SMSO SMS Provider Implementation
 * Documentation: https://api-docs.smso.ro/
 */
export class SMSOProvider implements ISMSOProvider {
  private readonly baseURL = 'https://app.smso.ro/api/v1';
  private readonly client: AxiosInstance;

  constructor(private config: SMSOConfig) {
    this.client = axios.create({
      baseURL: this.baseURL,
      headers: {
        'X-Authorization': config.apiKey,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      maxRedirects: 0,
      timeout: 5000, // 5 seconds
    });

    // Add response interceptor for error handling
    this.client.interceptors.response.use(
      (response) => response,
      (error) => error.config?.url === '/send' ? Promise.reject(error) : this.handleError(error)
    );
  }

  /**
   * Check if provider is properly configured
   */
  isConfigured(): boolean {
    return !!(this.config.apiKey && this.config.senderId);
  }

  /**
   * Send verification code via SMS
   * Uses SMSO /send endpoint with type='otp'
   */
  async sendVerificationCode(phoneNumber: string, code: string, body?: string): Promise<boolean> {
    if (!this.isConfigured()) {
      logger.error('SMSO provider not configured');
      return false;
    }

    try {
      // Ensure phone number is in E.164 format
      const formattedPhone = phoneNumber.startsWith('+') ? phoneNumber : `+${phoneNumber}`;

      const params = new URLSearchParams({
        to: formattedPhone,
        sender: this.config.senderId,
        body: body ?? `Codul tau de verificare este: ${code}. Valabil 10 minute.`,
        type: 'otp',
        remove_special_chars: '1', // Convert diacritics to ASCII
      });

      const response = await this.client.post<SMSOSendResponse>('/send', params);

      if (response.data?.responseToken) return true;
      throw new Error('Missing SMS acknowledgement');
    } catch (error) {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (refusedBeforeSend(error) || (status && [400, 401, 402, 403, 404, 422, 429].includes(status))) return false;
      throw new Error('Unconfirmed SMS submission');
    }
  }

  async sendMessage(phoneNumber: string, message: string): Promise<boolean> {
    if (!this.isConfigured()) return false;
    try {
      const formattedPhone = phoneNumber.startsWith('+') ? phoneNumber : `+${phoneNumber}`;
      const params = new URLSearchParams({
        to: formattedPhone,
        sender: this.config.senderId,
        body: message,
        type: 'transactional',
        remove_special_chars: '1',
      });
      const response = await this.client.post<SMSOSendResponse>('/send', params);
      if (!response.data?.responseToken) throw new Error('Missing SMS acknowledgement');
      return true;
    } catch (error) {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (refusedBeforeSend(error) || (status && [400, 401, 402, 403, 404, 422, 429].includes(status))) return false;
      throw new Error('Unconfirmed SMS submission');
    }
  }

  /**
   * Check remaining credit balance in SMSO account
   * Returns credit in eurocents (converts from euros returned by API)
   */
  async checkBalance(): Promise<{ credit: number }> {
    if (!this.isConfigured()) {
      throw new Error('SMSO provider not configured');
    }

    try {
      const response = await this.client.get<SMSOBalanceResponse>('/credit-check');

      // API returns value in euros, convert to eurocents for consistency
      const creditInEurocents = Math.round(response.data.credit_value * 100);

      logger.info('SMSO balance checked', {
        creditEuros: response.data.credit_value,
        creditEurocents: creditInEurocents
      });

      return { credit: creditInEurocents };
    } catch (error) {
      logger.error('Failed to check SMSO balance', error as Error);
      throw error;
    }
  }

  /**
   * Get list of available senders from SMSO account
   */
  async getSenders(): Promise<SMSOSender[]> {
    if (!this.isConfigured()) {
      throw new Error('SMSO provider not configured');
    }

    try {
      logger.info('Calling SMSO API: GET /senders');
      const response = await this.client.get<SMSOSender[]>('/senders');

      logger.info('SMSO senders retrieved successfully', {
        count: response.data.length,
        status: response.status
      });

      return response.data;
    } catch (error) {
      logger.error('Failed to get SMSO senders', error as Error);
      throw error;
    }
  }

  /**
   * Test connection to SMSO API
   * Attempts to fetch senders list to verify API key
   */
  async testConnection(): Promise<{ success: boolean; message: string }> {
    if (!this.isConfigured()) {
      logger.warn('SMSO test connection failed: not configured');
      return { success: false, message: 'SMSO provider not configured (missing API key or sender ID)' };
    }

    try {
      logger.info('Testing SMSO connection - fetching senders...');
      const startTime = Date.now();
      const senders = await this.getSenders();
      const duration = Date.now() - startTime;
      logger.info('SMSO connection test successful', {
        sendersCount: senders.length,
        duration: `${duration}ms`
      });
      return { success: true, message: 'Connection to SMSO API successful' };
    } catch (error: any) {
      logger.error('SMSO connection test failed', error);
      const errorMessage = error.message || 'Failed to connect to SMSO API';
      logger.info('SMSO test error details', {
        message: errorMessage,
        code: error.code,
        response: error.response?.data
      } as Record<string, unknown>);
      return {
        success: false,
        message: errorMessage,
      };
    }
  }

  /**
   * Handle SMSO API errors
   * Maps status codes to meaningful error messages
   */
  private handleError(error: any): never {
    if (error.response) {
      const status = error.response.status;
      const data: SMSOErrorResponse = error.response.data;

      switch (status) {
        case 400:
          logger.error('SMSO Bad Request');
          throw new Error(`Cerere invalidă: ${data.message || 'Verificați parametrii'}`);

        case 401:
          logger.error('SMSO Unauthorized');
          throw new Error('API key SMSO invalid');

        case 402:
          logger.error('SMSO Payment Required');
          throw new Error('Credit insuficient în contul SMSO');

        default:
          logger.error('SMSO Error');
          throw new Error(`Eroare SMSO (${status}): ${data.message || 'Eroare necunoscută'}`);
      }
    }

    if (error.request) {
      logger.error('SMSO Network Error');
      throw new Error('Eroare de rețea la conectarea cu SMSO');
    }

    throw error;
  }
}
