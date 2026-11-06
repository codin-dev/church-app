import { api } from './api';
import { ApiResponse } from '@/types';

export const accountClaimApi = {
  checkEligibility: async (
    verificationToken: string
  ): Promise<ApiResponse<{ eligible: boolean; name?: string; needsEmail?: boolean }>> => {
    return api.post('/account-claim/eligibility', { verificationToken }, false);
  },

  create: async (
    verificationToken: string,
    password: string,
    gdprConsent: {
      consentGiven: boolean;
      privacyPolicyVersion: string;
      termsVersion: string;
    },
    email?: string
  ): Promise<ApiResponse<{ email: string }>> => {
    return api.post('/account-claim/create', {
      verificationToken,
      password,
      gdprConsent,
      email: email || undefined,
    });
  },
};
