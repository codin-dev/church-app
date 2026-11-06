import { API_BASE } from './apiBase';

export interface Document {
  id: number;
  member_id: number;
  file_name: string;
  original_name: string;
  file_path: string;
  file_size: number;
  file_type: string;
  category: 'acte_identitate' | 'adeverinte' | 'alte_documente';
  description: string | null;
  uploaded_by: number;
  uploaded_at: string;
  updated_at: string;
  url: string;
}

export interface DocumentStats {
  count: number;
  totalSize: number;
}

export const documentApi = {
  // Upload document
  async uploadDocument(
    memberId: number,
    file: File,
    category: string,
    description?: string
  ): Promise<{ success: boolean; message: string; data?: Document }> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('category', category);
    if (description) {
      formData.append('description', description);
    }

    const response = await fetch(
      `${API_BASE}/members/${memberId}/documents`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: formData,
      }
    );

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.message || 'Failed to upload document');
    }

    return response.json();
  },

  // Get member documents
  async getMemberDocuments(
    memberId: number,
    category?: string
  ): Promise<{ success: boolean; data: Document[] }> {
    const params = new URLSearchParams();
    if (category) {
      params.append('category', category);
    }

    const response = await fetch(
      `${API_BASE}/members/${memberId}/documents?${params.toString()}`,
      {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      }
    );

    if (!response.ok) {
      throw new Error('Failed to fetch documents');
    }

    return response.json();
  },

  // Get my documents (for regular members)
  async getMyDocuments(): Promise<{ success: boolean; data: Document[] }> {
    const response = await fetch(`${API_BASE}/my-documents`, {
      headers: {
        Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
      },
    });

    if (!response.ok) {
      throw new Error('Failed to fetch documents');
    }

    return response.json();
  },

  // Get document by ID
  async getDocument(
    documentId: number
  ): Promise<{ success: boolean; data: Document }> {
    const response = await fetch(`${API_BASE}/documents/${documentId}`, {
      headers: {
        Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
      },
    });

    if (!response.ok) {
      throw new Error('Failed to fetch document');
    }

    return response.json();
  },

  // Delete document
  async deleteDocument(
    documentId: number
  ): Promise<{ success: boolean; message: string }> {
    const response = await fetch(`${API_BASE}/documents/${documentId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
      },
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.message || 'Failed to delete document');
    }

    return response.json();
  },

  // Update document description
  async updateDescription(
    documentId: number,
    description: string
  ): Promise<{ success: boolean; message: string; data?: Document }> {
    const response = await fetch(
      `${API_BASE}/documents/${documentId}/description`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({ description }),
      }
    );

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.message || 'Failed to update description');
    }

    return response.json();
  },

  // Get document stats
  async getDocumentStats(
    memberId: number
  ): Promise<{ success: boolean; data: DocumentStats }> {
    const response = await fetch(
      `${API_BASE}/members/${memberId}/documents/stats`,
      {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      }
    );

    if (!response.ok) {
      throw new Error('Failed to fetch document stats');
    }

    return response.json();
  },

  // Download document with authentication
  async downloadDocument(documentId: number, filename: string): Promise<void> {
    const response = await fetch(`${API_BASE}/documents/${documentId}/download`, {
      headers: {
        Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
      },
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.message || 'Failed to download document');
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
