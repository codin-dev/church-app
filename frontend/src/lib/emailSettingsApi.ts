import { api } from './api';
import { ApiResponse } from '@/types';

export interface EmailSettings {
  host: string;
  port: number;
  secure: boolean;
  username: string;
  senderName: string;
  senderEmail: string;
  appPasswordConfigured: boolean;
}

export const emailSettingsApi = {
  get: async (): Promise<ApiResponse<EmailSettings | null>> =>
    api.get('/settings/email'),

  save: async (settings: {
    host: string;
    port: number;
    secure: boolean;
    username: string;
    appPassword?: string;
    senderName: string;
    senderEmail: string;
  }): Promise<ApiResponse<EmailSettings>> =>
    api.put('/settings/email', settings),

  test: async (recipient: string): Promise<ApiResponse<void>> =>
    api.post('/settings/email/test', { recipient }),
};
