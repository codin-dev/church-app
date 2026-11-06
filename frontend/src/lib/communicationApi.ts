import { api } from './api';
import { ApiResponse } from '@/types';

export interface CommunicationFilters {
  gender: string;
  isRegistered: string;
  minAge: string;
  maxAge: string;
}

export interface EmailRecipient {
  id: number;
  email: string;
  full_name: string;
}

export interface BulkEmailResult {
  sent: number;
  failed: number;
  skipped: number;
  failedMemberIds: number[];
}

export interface EmailRecipientPage {
  recipients: EmailRecipient[];
  total: number;
}

export function buildFilterBody(filters: CommunicationFilters) {
  return {
    ...(filters.gender ? { gender: filters.gender } : {}),
    ...(filters.isRegistered ? { isRegistered: filters.isRegistered === 'true' } : {}),
    ...(filters.minAge ? { minAge: Number(filters.minAge) } : {}),
    ...(filters.maxAge ? { maxAge: Number(filters.maxAge) } : {}),
  };
}

export const communicationApi = {
  getRecipients: async (filters: CommunicationFilters, offset: number): Promise<ApiResponse<EmailRecipientPage>> => {
    return api.post('/communications/recipients', { filters: buildFilterBody(filters), offset });
  },

  sendEmail: async (
    memberIds: number[],
    subject: string,
    message: string,
    filters: CommunicationFilters
  ): Promise<ApiResponse<BulkEmailResult>> =>
    api.post('/communications/email', {
      memberIds,
      subject,
      message,
      filters: buildFilterBody(filters),
    }),
};
