import { api } from './api';
import { ApiResponse } from '@/types';

export interface LegalDocument {
  id: number;
  document_type: 'privacy_policy' | 'terms_of_service';
  version: string;
  content: string;
  effective_date: string;
  created_at: string;
  created_by: number | null;
}

export interface ConsentStatus {
  consentGiven: boolean;
  consentDate: string | null;
  consentWithdrawn: boolean;
  privacyPolicyVersion: string | null;
  termsVersion: string | null;
}

export const legalApi = {
  /**
   * Get current privacy policy (public, no auth required)
   */
  getPrivacyPolicy: async (): Promise<ApiResponse<LegalDocument>> => {
    return api.get('/legal/privacy-policy');
  },

  /**
   * Get current terms of service (public, no auth required)
   */
  getTermsOfService: async (): Promise<ApiResponse<LegalDocument>> => {
    return api.get('/legal/terms-of-service');
  },

  /**
   * Get all versions of a document type (admin only)
   */
  getAllVersions: async (
    type: 'privacy_policy' | 'terms_of_service'
  ): Promise<ApiResponse<LegalDocument[]>> => {
    return api.get(`/legal/${type}/versions`);
  },

  /**
   * Create a new version of a document (admin only)
   */
  createDocument: async (
    type: 'privacy_policy' | 'terms_of_service',
    data: {
      version: string;
      content: string;
      effectiveDate: string;
    }
  ): Promise<ApiResponse<LegalDocument>> => {
    return api.post(`/legal/${type}`, data);
  },

  /**
   * Update a legal document (admin only, only before effective date)
   */
  updateDocument: async (
    id: number,
    data: {
      content: string;
      effectiveDate?: string;
    }
  ): Promise<ApiResponse<LegalDocument>> => {
    return api.put(`/legal/document/${id}`, data);
  },

  /**
   * Delete a legal document (admin only, only before effective date)
   */
  deleteDocument: async (id: number): Promise<ApiResponse<void>> => {
    return api.delete(`/legal/document/${id}`);
  },

  /**
   * Withdraw GDPR consent (authenticated)
   */
  withdrawConsent: async (): Promise<ApiResponse<void>> => {
    return api.post('/auth/withdraw-consent', {});
  },

  /**
   * Get GDPR consent status (authenticated)
   */
  getConsentStatus: async (): Promise<ApiResponse<ConsentStatus>> => {
    return api.get('/auth/consent-status');
  },
};
