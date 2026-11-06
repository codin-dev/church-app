import { api } from './api';
import { RegistrationRequest, ApiResponse } from '@/types';
import { API_BASE } from './apiBase';

export const registrationApi = {
  getAll: async (status?: 'pending' | 'approved' | 'rejected'): Promise<ApiResponse<RegistrationRequest[]>> => {
    const query = status ? `?status=${status}` : '';
    return api.get(`/registrations${query}`);
  },

  getById: async (id: number): Promise<ApiResponse<RegistrationRequest>> => {
    return api.get(`/registrations/${id}`);
  },

  approve: async (id: number): Promise<ApiResponse<any>> => {
    return api.post(`/registrations/${id}/approve`, {});
  },

  reject: async (id: number, reason: string): Promise<ApiResponse<any>> => {
    return api.post(`/registrations/${id}/reject`, { reason });
  },

  /** The request laid out like the paper form, to print, sign and stamp before approving. */
  downloadPdf: async (id: number): Promise<void> => {
    const response = await fetch(`${API_BASE}/registrations/${id}/pdf`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` },
    });
    if (!response.ok) throw new Error('Failed to download PDF');

    const match = response.headers.get('Content-Disposition')?.match(/filename="?([^";]+)"?/);
    const url = window.URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = match?.[1] ?? `cerere_membru_${id}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
};
