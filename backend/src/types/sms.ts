// SMS Provider Types and Interfaces

/**
 * Supported SMS providers
 */
export type SMSProviderType = 'console' | 'twilio' | 'smso';

/**
 * Console provider configuration (no credentials needed)
 */
export interface ConsoleConfig {
  // Empty object - console mode doesn't need configuration
}

/**
 * Twilio provider configuration
 */
export interface TwilioConfig {
  accountSid: string;
  authToken: string;
  phoneNumber: string;
}

/**
 * SMSO provider configuration
 */
export interface SMSOConfig {
  apiKey: string;
  senderId: string;
}

/**
 * Union type for all provider configurations
 */
export type SMSProviderConfig = ConsoleConfig | TwilioConfig | SMSOConfig;

/**
 * SMS Settings database model
 */
export interface SMSSettings {
  id: number;
  provider: SMSProviderType;
  is_active: boolean;
  config: SMSProviderConfig;
  created_at: Date;
  updated_at: Date;
  updated_by: number | null;
}

/**
 * DTO for creating/updating SMS settings
 */
export interface CreateSMSSettingsDTO {
  provider: SMSProviderType;
  config: SMSProviderConfig;
}

export interface UpdateSMSSettingsDTO {
  config?: SMSProviderConfig;
}

/**
 * SMS Provider interface that all providers must implement
 */
export interface ISMSProvider {
  /**
   * Send verification code via SMS
   */
  /** `body` replaces the provider's default wording; it must contain the code. */
  sendVerificationCode(phoneNumber: string, code: string, body?: string): Promise<boolean>;
  sendMessage(phoneNumber: string, message: string): Promise<boolean>;

  /**
   * Check if SMS service is configured and ready
   */
  isConfigured(): boolean;
}

/**
 * Extended interface for SMSO-specific features
 */
export interface ISMSOProvider extends ISMSProvider {
  /**
   * Check remaining credit balance (SMSO specific)
   */
  checkBalance(): Promise<{ credit: number }>;

  /**
   * Get list of available senders (SMSO specific)
   */
  getSenders(): Promise<Array<{ id: string; name: string; pricePerMessage: number }>>;
}

/**
 * SMSO API Response types
 */
export interface SMSOSendResponse {
  responseToken: string;
  status: number;
  cost: number; // in eurocents
}

export interface SMSOBalanceResponse {
  status: number;
  credit_value: number; // in euros (not eurocents!)
}

export interface SMSOSender {
  id: string;
  name: string;
  pricePerMessage: number;
}

export interface SMSOErrorResponse {
  status: number;
  message: string;
  errors?: Record<string, string[]>;
}

/**
 * Type guards for provider config validation
 */
export function isTwilioConfig(config: SMSProviderConfig): config is TwilioConfig {
  return 'accountSid' in config && 'authToken' in config && 'phoneNumber' in config;
}

export function isSMSOConfig(config: SMSProviderConfig): config is SMSOConfig {
  return 'apiKey' in config && 'senderId' in config;
}

export function isConsoleConfig(config: SMSProviderConfig): config is ConsoleConfig {
  return Object.keys(config).length === 0;
}
