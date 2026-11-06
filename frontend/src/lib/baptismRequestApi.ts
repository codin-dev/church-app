import { api } from './api';
import { BaptismRequest, ApiResponse } from '@/types';
import { API_BASE } from './apiBase';

export const baptismRequestApi = {
  getAll: async (status?: 'pending' | 'approved' | 'rejected' | 'completed'): Promise<ApiResponse<BaptismRequest[]>> => {
    const query = status ? `?status=${status}` : '';
    return api.get(`/baptism-requests${query}`);
  },

  getById: async (id: number): Promise<ApiResponse<BaptismRequest>> => {
    return api.get(`/baptism-requests/${id}`);
  },

  approve: async (id: number): Promise<ApiResponse<any>> => {
    return api.post(`/baptism-requests/${id}/approve`, {});
  },

  reject: async (id: number, reason: string): Promise<ApiResponse<any>> => {
    return api.post(`/baptism-requests/${id}/reject`, { reason });
  },

  complete: async (id: number): Promise<ApiResponse<any>> => {
    return api.post(`/baptism-requests/${id}/complete`, {});
  },

  delete: async (id: number): Promise<ApiResponse<any>> => {
    return api.delete(`/baptism-requests/${id}`);
  },

  downloadPdf: async (id: number): Promise<void> => {
    const response = await fetch(`${API_BASE}/baptism-requests/${id}/download-pdf`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${localStorage.getItem('accessToken')}`,
      },
    });

    if (!response.ok) {
      throw new Error('Failed to download PDF');
    }

    // Get the filename from Content-Disposition header or use default
    const contentDisposition = response.headers.get('Content-Disposition');
    let filename = `cerere_botez_${id}.pdf`;
    if (contentDisposition) {
      const match = contentDisposition.match(/filename="?(.+)"?/);
      if (match) filename = match[1];
    }

    // Create blob and download
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  },
};
