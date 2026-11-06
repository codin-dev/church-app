import { api as apiClient } from '../api';

export type SMSProviderType = 'console' | 'twilio' | 'smso';

export interface ConsoleConfig {
  // Empty object for console provider
}

export interface TwilioConfig {
  accountSid: string;
  authToken: string;
  phoneNumber: string;
}

export interface SMSOConfig {
  apiKey: string;
  senderId: string;
}

export type SMSProviderConfig = ConsoleConfig | TwilioConfig | SMSOConfig;

/** What the API returns: secrets are never sent, only whether they are saved. */
export type StoredSMSConfig = Partial<TwilioConfig> & Partial<SMSOConfig> & { authToken_set?: boolean; apiKey_set?: boolean };

export interface SMSSettings {
  id: number;
  provider: SMSProviderType;
  is_active: boolean;
  config: StoredSMSConfig;
  created_at: string;
  updated_at: string;
  updated_by: number | null;
}

export interface CreateSMSSettingsDTO {
  provider: SMSProviderType;
  config: SMSProviderConfig;
}

export interface UpdateSMSSettingsDTO {
  config: SMSProviderConfig;
}

export interface TestConnectionResult {
  success: boolean;
  message: string;
}

export interface SMSOBalanceResponse {
  credit: number; // in eurocents
}

export interface SMSOSender {
  id: string;
  name: string;
  pricePerMessage: number;
}

export const smsSettingsApi = {
  /**
   * Get all SMS provider configurations
   */
  getAll: async (): Promise<SMSSettings[]> => {
    const response = await apiClient.get<SMSSettings[]>('/sms-settings');
    return response.data as SMSSettings[];
  },

  /**
   * Get currently active SMS provider
   */
  getActive: async (): Promise<SMSSettings | null> => {
    const response = await apiClient.get<SMSSettings | null>('/sms-settings/active');
    return response.data as SMSSettings | null;
  },

  /**
   * Get SMS provider by ID
   */
  getById: async (id: number): Promise<SMSSettings> => {
    const response = await apiClient.get<SMSSettings>(`/sms-settings/${id}`);
    return response.data as SMSSettings;
  },

  /**
   * Create new SMS provider configuration
   */
  create: async (data: CreateSMSSettingsDTO): Promise<SMSSettings> => {
    const response = await apiClient.post<SMSSettings>('/sms-settings', data);
    return response.data as SMSSettings;
  },

  /**
   * Update SMS provider configuration
   */
  update: async (id: number, data: UpdateSMSSettingsDTO): Promise<SMSSettings> => {
    const response = await apiClient.put<SMSSettings>(`/sms-settings/${id}`, data);
    return response.data as SMSSettings;
  },

  /**
   * Activate a specific provider (deactivates others)
   */
  activate: async (id: number): Promise<SMSSettings> => {
    const response = await apiClient.put<SMSSettings>(`/sms-settings/${id}/activate`, {});
    return response.data as SMSSettings;
  },

  /**
   * Delete SMS provider configuration
   */
  delete: async (id: number): Promise<void> => {
    await apiClient.delete(`/sms-settings/${id}`);
  },

  /**
   * Test connection to SMS provider
   */
  testConnection: async (provider: SMSProviderType, config: SMSProviderConfig): Promise<TestConnectionResult> => {
    const response = await apiClient.post<TestConnectionResult>('/sms-settings/test', {
      provider,
      config,
    });
    return response as TestConnectionResult;
  },

  /**
   * Get SMSO balance (only if SMSO is active)
   */
  getBalance: async (): Promise<SMSOBalanceResponse> => {
    const response = await apiClient.get<SMSOBalanceResponse>('/sms-settings/balance');
    return response.data as SMSOBalanceResponse;
  },

  /**
   * Get SMSO senders list
   * If providerId is provided, get senders for that specific provider
   * Otherwise, get senders for the active SMSO provider
   */
  getSenders: async (providerId?: number): Promise<SMSOSender[]> => {
    const url = providerId ? `/sms-settings/${providerId}/senders` : '/sms-settings/senders';
    const response = await apiClient.get<SMSOSender[]>(url);
    return response.data as SMSOSender[];
  },
};
