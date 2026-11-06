import { api as apiClient } from '../api';
import { API_BASE } from '../apiBase';

export type InventoryCategory =
  | 'furniture'
  | 'electronics'
  | 'musical_instruments'
  | 'kitchen'
  | 'office'
  | 'sound_light'
  | 'decoration'
  | 'books'
  | 'other';

export type InventoryStatus =
  | 'active'
  | 'stored'
  | 'defective'
  | 'sold'
  | 'donated'
  | 'lost'
  | 'written_off';

export type InventoryCondition = 'new' | 'good' | 'fair' | 'poor' | 'broken';

export interface InventoryItem {
  id: number;
  inventory_number: string;
  name: string;
  category: InventoryCategory;
  purchase_price: number | null;
  estimated_value: number | null;
  purchase_date: string | null;
  condition: InventoryCondition;
  status: InventoryStatus;
  location: string | null;
  description: string | null;
  notes: string | null;
  image_path: string | null;
  document_path: string | null;
  created_by: number | null;
  created_at: string;
  updated_by: number | null;
  updated_at: string | null;
  deleted: boolean;
  deleted_at: string | null;
  deleted_by: number | null;
}

export interface CreateInventoryItemData {
  inventory_number?: string;
  name: string;
  category: InventoryCategory;
  purchase_price?: number;
  estimated_value?: number;
  purchase_date?: string;
  condition?: InventoryCondition;
  status?: InventoryStatus;
  location?: string;
  description?: string;
  notes?: string;
  image_path?: string;
  document_path?: string;
}

export interface UpdateInventoryItemData {
  name?: string;
  category?: InventoryCategory;
  purchase_price?: number;
  estimated_value?: number;
  purchase_date?: string;
  condition?: InventoryCondition;
  status?: InventoryStatus;
  location?: string;
  description?: string;
  notes?: string;
  image_path?: string;
  document_path?: string;
}

export interface InventoryStatusHistory {
  id: number;
  inventory_item_id: number;
  old_status: InventoryStatus | null;
  new_status: InventoryStatus;
  changed_by: number;
  changed_at: string;
  notes: string | null;
}

export interface InventoryStats {
  total_items: number;
  total_value: number;
  by_category: { category: string; count: number; total_value: number }[];
  by_status: { status: string; count: number }[];
  by_condition: { condition: string; count: number }[];
}

export interface InventoryListResponse {
  items: InventoryItem[];
  total: number;
  page: number;
  limit: number;
}

export const inventoryApi = {
  // Get all inventory items with filters
  getAll: async (params?: {
    page?: number;
    limit?: number;
    search?: string;
    category?: InventoryCategory;
    status?: InventoryStatus;
    condition?: InventoryCondition;
    sortField?: string;
    sortDirection?: 'asc' | 'desc';
  }): Promise<InventoryListResponse> => {
    const queryParams = new URLSearchParams();
    if (params?.page) queryParams.append('page', params.page.toString());
    if (params?.limit) queryParams.append('limit', params.limit.toString());
    if (params?.search) queryParams.append('search', params.search);
    if (params?.category) queryParams.append('category', params.category);
    if (params?.status) queryParams.append('status', params.status);
    if (params?.condition) queryParams.append('condition', params.condition);
    if (params?.sortField) queryParams.append('sortField', params.sortField);
    if (params?.sortDirection) queryParams.append('sortDirection', params.sortDirection);

    const response = await apiClient.get<InventoryListResponse>(`/inventory?${queryParams.toString()}`);
    return response.data as InventoryListResponse;
  },

  // Get inventory item by ID
  getById: async (id: number): Promise<InventoryItem> => {
    const response = await apiClient.get<InventoryItem>(`/inventory/${id}`);
    return response.data as InventoryItem;
  },

  // Get status history for an item
  getStatusHistory: async (id: number): Promise<InventoryStatusHistory[]> => {
    const response = await apiClient.get<InventoryStatusHistory[]>(`/inventory/${id}/history`);
    return response.data as InventoryStatusHistory[];
  },

  // Get inventory statistics
  getStats: async (): Promise<InventoryStats> => {
    const response = await apiClient.get<InventoryStats>('/inventory/stats');
    return response.data as InventoryStats;
  },

  // Create new inventory item
  create: async (data: CreateInventoryItemData): Promise<InventoryItem> => {
    const response = await apiClient.post<InventoryItem>('/inventory', data);
    return response.data as InventoryItem;
  },

  // Update inventory item
  update: async (id: number, data: UpdateInventoryItemData): Promise<InventoryItem> => {
    const response = await apiClient.put<InventoryItem>(`/inventory/${id}`, data);
    return response.data as InventoryItem;
  },

  // Delete inventory item (soft delete)
  delete: async (id: number): Promise<void> => {
    await apiClient.delete(`/inventory/${id}`);
  },

  // Export all inventory items to CSV
  exportCSV: async (): Promise<void> => {
    const response = await fetch(`${API_BASE}/inventory/export`, {
      headers: {
        Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
      },
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.message || 'Failed to export CSV');
    }

    // Create blob from response
    const blob = await response.blob();

    // Create temporary download link
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inventar-${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();

    // Cleanup
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  },
};

// Helper functions for labels
export const getCategoryLabel = (category: InventoryCategory): string => {
  const labels: Record<InventoryCategory, string> = {
    furniture: 'Mobilier',
    electronics: 'Electronică',
    musical_instruments: 'Instrumente muzicale',
    kitchen: 'Bucătărie',
    office: 'Birou',
    sound_light: 'Sonorizare/Lumini',
    decoration: 'Decorațiuni',
    books: 'Cărți',
    other: 'Altele',
  };
  return labels[category] || category;
};

export const getStatusLabel = (status: InventoryStatus): string => {
  const labels: Record<InventoryStatus, string> = {
    active: 'În uz / Activ',
    stored: 'Depozitat',
    defective: 'Defect / Necesită reparație',
    sold: 'Vândut',
    donated: 'Donat',
    lost: 'Pierdut/Furat',
    written_off: 'Radiat din inventar',
  };
  return labels[status] || status;
};

export const getConditionLabel = (condition: InventoryCondition): string => {
  const labels: Record<InventoryCondition, string> = {
    new: 'Nou',
    good: 'Bun',
    fair: 'Uzat',
    poor: 'Slab',
    broken: 'Stricat',
  };
  return labels[condition] || condition;
};

export const getStatusColor = (status: InventoryStatus): string => {
  const colors: Record<InventoryStatus, string> = {
    active: '#10b981', // green
    stored: '#6b7280', // gray
    defective: '#f59e0b', // orange
    sold: '#3b82f6', // blue
    donated: '#8b5cf6', // purple
    lost: '#ef4444', // red
    written_off: '#6b7280', // gray
  };
  return colors[status] || '#6b7280';
};

export const getConditionColor = (condition: InventoryCondition): string => {
  const colors: Record<InventoryCondition, string> = {
    new: '#10b981', // green
    good: '#3b82f6', // blue
    fair: '#f59e0b', // orange
    poor: '#f97316', // dark orange
    broken: '#ef4444', // red
  };
  return colors[condition] || '#6b7280';
};
