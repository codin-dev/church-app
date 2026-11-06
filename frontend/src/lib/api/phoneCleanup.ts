import { api as apiClient } from '../api';

export interface InvalidPhoneMember {
  id: number;
  first_name: string;
  last_name: string;
  email: string | null;
  phone_number: string | null;
  suggested_fix: string | null;
}

export interface FixPhoneResult {
  fixed: number;
  failed: number;
  errors: Array<{
    memberId: number;
    error: string;
  }>;
}

export const phoneCleanupApi = {
  /**
   * Get all members with invalid phone numbers
   */
  getInvalidPhones: async (): Promise<InvalidPhoneMember[]> => {
    const response = await apiClient.get<InvalidPhoneMember[]>('/diagnostics/phone/invalid');
    return response.data as InvalidPhoneMember[];
  },

  /**
   * Fix phone numbers for selected members
   */
  fixPhoneNumbers: async (memberIds: number[]): Promise<FixPhoneResult> => {
    const response = await apiClient.post<FixPhoneResult>('/diagnostics/phone/fix', { memberIds });
    return response.data as FixPhoneResult;
  },
};
