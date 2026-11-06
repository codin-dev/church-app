import { api } from './api';
import {
  CertificateRequest,
  IssuedCertificate,
  CertificateRequestWithCertificate,
  ApiResponse,
  CertificateDraft,
  CertificateDraftFields,
  CertificateRequestTemplate,
  CertificateTemplate,
  CertificateTemplateInput,
  CertificateTemplatePreview
} from '@/types';
import { API_BASE } from './apiBase';

export const certificateApi = {
  // ===== CERTIFICATE REQUESTS (CERERI) =====

  // Number the next certificate will get from the document registry (shown in the approval dialog)
  getNextCertificateNumber: async (requestId: number): Promise<ApiResponse<{ nextNumber: string }>> => {
    return api.get(`/certificates/requests/${requestId}/next-number`);
  },

  // Header, signatures and editable text of a certificate, filled from the fields typed so far (approval dialog)
  getDraft: async (requestId: number, fields: CertificateDraftFields): Promise<ApiResponse<CertificateDraft>> => {
    const query = new URLSearchParams();
    Object.entries(fields).forEach(([name, value]) => {
      if (typeof value === 'string' && value.trim()) query.append(name, value.trim());
    });
    return api.get(`/certificates/requests/${requestId}/draft?${query.toString()}`);
  },

  // Templates each certificate type is printed with (Setări → Modele adeverințe)
  getTemplates: async (): Promise<ApiResponse<CertificateTemplate[]>> => {
    return api.get('/certificates/templates');
  },

  saveTemplate: async (type: string, template: CertificateTemplateInput): Promise<ApiResponse<CertificateTemplate[]>> => {
    return api.put(`/certificates/templates/${type}`, template);
  },

  resetTemplate: async (type: string): Promise<ApiResponse<CertificateTemplate[]>> => {
    return api.post(`/certificates/templates/${type}/reset`, {});
  },

  // An unsaved template text filled with sample data
  previewTemplate: async (type: string, bodyHtml: string, gender: 'M' | 'F'): Promise<ApiResponse<CertificateTemplatePreview>> => {
    return api.post(`/certificates/templates/${type}/preview`, { bodyHtml, gender });
  },

  // The request a member signs for each certificate type (Setări → Modele adeverințe → Cererea)
  getRequestTemplates: async (): Promise<ApiResponse<CertificateRequestTemplate[]>> => {
    return api.get('/certificates/request-templates');
  },

  saveRequestTemplate: async (type: string, template: { bodyMale: string; bodyFemale: string }): Promise<ApiResponse<CertificateRequestTemplate[]>> => {
    return api.put(`/certificates/request-templates/${type}`, template);
  },

  resetRequestTemplate: async (type: string): Promise<ApiResponse<CertificateRequestTemplate[]>> => {
    return api.post(`/certificates/request-templates/${type}/reset`, {});
  },

  previewRequestTemplate: async (type: string, bodyHtml: string, gender: 'M' | 'F'): Promise<ApiResponse<{ bodyHtml: string }>> => {
    return api.post(`/certificates/request-templates/${type}/preview`, { bodyHtml, gender });
  },

  // Get all requests (filtered by role on backend)
  getAllRequests: async (params?: {
    status?: 'pending' | 'approved' | 'rejected' | 'issued';
    certificateType?: string;
  }): Promise<ApiResponse<CertificateRequest[]>> => {
    const queryParams = new URLSearchParams();
    if (params?.status) queryParams.append('status', params.status);
    if (params?.certificateType) queryParams.append('certificateType', params.certificateType);

    return api.get(`/certificates/requests?${queryParams.toString()}`);
  },

  // Get all requests with certificate details
  getAllRequestsWithCertificates: async (params?: {
    status?: 'pending' | 'approved' | 'rejected' | 'issued';
  }): Promise<ApiResponse<CertificateRequestWithCertificate[]>> => {
    const queryParams = new URLSearchParams();
    if (params?.status) queryParams.append('status', params.status);

    return api.get(`/certificates/requests/with-certificates?${queryParams.toString()}`);
  },

  // Get a single request by ID
  getRequestById: async (id: number): Promise<ApiResponse<CertificateRequest>> => {
    return api.get(`/certificates/requests/${id}`);
  },

  // Get a single request with certificate
  getRequestWithCertificate: async (id: number): Promise<ApiResponse<CertificateRequestWithCertificate>> => {
    return api.get(`/certificates/requests/${id}/with-certificate`);
  },

  // Create a new certificate request
  createRequest: async (
    memberId: number,
    certificateType: string,
    additionalData?: any
  ): Promise<ApiResponse<CertificateRequest>> => {
    return api.post('/certificates/requests', { memberId, certificateType, additionalData });
  },

  // Approve a request (also generates PDF and creates certificate)
  approveRequest: async (id: number, updatedData?: any, confirmPublicApplicant = false): Promise<ApiResponse<{
    request: CertificateRequest;
    certificate: IssuedCertificate;
  }>> => {
    return api.post(`/certificates/requests/${id}/approve`, { updatedData, confirmPublicApplicant });
  },

  // Reject a request
  rejectRequest: async (id: number, rejectionReason: string): Promise<ApiResponse<CertificateRequest>> => {
    return api.post(`/certificates/requests/${id}/reject`, { rejectionReason });
  },

  // Delete a request and any certificate issued for it
  deleteRequest: async (id: number): Promise<ApiResponse<void>> => {
    return api.delete(`/certificates/requests/${id}`);
  },

  // Regenerate an already-issued certificate (updates the PDF, keeps the number)
  regenerateRequest: async (id: number, updatedData?: any): Promise<ApiResponse<{
    request: CertificateRequest;
    certificate: IssuedCertificate;
  }>> => {
    return api.post(`/certificates/requests/${id}/regenerate`, { updatedData });
  },

  // Re-issue a certificate whose registry number was cancelled (new number, new PDF)
  reissueCertificate: async (certificateId: number): Promise<ApiResponse<{
    request: CertificateRequest;
    certificate: IssuedCertificate;
  }>> => {
    return api.post(`/certificates/${certificateId}/reissue`, {});
  },

  // ===== ISSUED CERTIFICATES (ADEVERINȚE EMISE) =====

  // Get all issued certificates (filtered by role on backend)
  getAllIssuedCertificates: async (): Promise<ApiResponse<IssuedCertificate[]>> => {
    return api.get('/certificates/issued');
  },

  // Get a specific issued certificate by ID
  getIssuedCertificateById: async (id: number): Promise<ApiResponse<IssuedCertificate>> => {
    return api.get(`/certificates/issued/${id}`);
  },

  // Get all issued certificates for a specific member
  getMemberIssuedCertificates: async (memberId: number): Promise<ApiResponse<IssuedCertificate[]>> => {
    return api.get(`/certificates/issued/member/${memberId}`);
  },

  // Download certificate with authentication
  downloadCertificate: async (certificateId: number, filename: string): Promise<void> => {
    const response = await fetch(`${API_BASE}/certificates/issued/${certificateId}/download`, {
      headers: {
        Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
      },
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.message || 'Failed to download certificate');
    }

    // Create blob from response
    const blob = await response.blob();

    // Create temporary download link
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();

    // Cleanup
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  },

  // Download request PDF with authentication
  downloadRequest: async (requestId: number, filename: string): Promise<void> => {
    const response = await fetch(`${API_BASE}/certificates/requests/${requestId}/download`, {
      headers: {
        Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
      },
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.message || 'Failed to download request');
    }

    // Create blob from response
    const blob = await response.blob();

    // Create temporary download link
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();

    // Cleanup
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  },
};
