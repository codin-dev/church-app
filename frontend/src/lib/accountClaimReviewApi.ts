import { api } from './api';
import { ApiResponse } from '@/types';
import type { PendingClaim } from './accountClaims';

export const accountClaimReviewApi = {
  listPending: (): Promise<ApiResponse<PendingClaim[]>> => api.get('/account-claims'),
  approve: (userId: number): Promise<ApiResponse<unknown>> => api.post(`/account-claims/${userId}/approve`, {}),
  reject: (userId: number): Promise<ApiResponse<unknown>> => api.post(`/account-claims/${userId}/reject`, {}),
};
