import { api as apiClient } from '../api';
import { API_BASE } from '../apiBase';

export interface Song {
  id: number;
  title: string;
  number: string | null;
  original_key: string | null;
  tempo: string | null;
  time_signature: string | null;
  chordpro_source?: string | null;
  category_id: number | null;
  category_name?: string;
  notes: string | null;
  author: string | null;
  copyright: string | null;
  created_by: number | null;
  created_by_name?: string;
  created_at: string;
  updated_by: number | null;
  updated_at: string;
  deleted: boolean;
  deleted_at: string | null;
  deleted_by: number | null;
}

export interface SongCategory {
  id: number;
  name: string;
  is_predefined: boolean;
  created_at: string;
  created_by: number | null;
}

export interface CreateSongData {
  title: string;
  number?: string;
  original_key?: string;
  tempo?: string;
  time_signature?: string;
  chordpro_source: string;
  category_id?: number;
  notes?: string;
  author?: string;
  copyright?: string;
}

export interface UpdateSongData {
  title?: string;
  number?: string;
  original_key?: string;
  tempo?: string;
  time_signature?: string;
  chordpro_source?: string;
  category_id?: number;
  notes?: string;
  author?: string;
  copyright?: string;
}

export interface SongListResponse {
  items: Song[];
  total: number;
}

export interface SongStats {
  total: number;
  by_category: { category: string; count: number }[];
  by_key: { key: string; count: number }[];
}

export interface SongFilters {
  page?: number;
  limit?: number;
  search?: string;
  category_id?: number;
  original_key?: string;
  has_chords?: boolean;
  sortField?: string;
  sortDirection?: 'asc' | 'desc';
}

// API functions
export const songsApi = {
  // Songs
  async getAll(filters: SongFilters = {}): Promise<SongListResponse> {
    const params = new URLSearchParams();
    if (filters.page) params.append('page', filters.page.toString());
    if (filters.limit) params.append('limit', filters.limit.toString());
    if (filters.search) params.append('search', filters.search);
    if (filters.category_id) params.append('category_id', filters.category_id.toString());
    if (filters.original_key) params.append('original_key', filters.original_key);
    if (filters.has_chords !== undefined) params.append('has_chords', filters.has_chords.toString());
    if (filters.sortField) params.append('sortField', filters.sortField);
    if (filters.sortDirection) params.append('sortDirection', filters.sortDirection);

    const response = await apiClient.get<SongListResponse>(`/songs?${params.toString()}`);
    return response.data as SongListResponse;
  },

  async getById(id: number, transposeKey?: string): Promise<Song> {
    const params = transposeKey ? `?transpose_to=${transposeKey}` : '';
    const response = await apiClient.get<Song>(`/songs/${id}${params}`);
    return response.data as Song;
  },

  async create(data: CreateSongData): Promise<Song> {
    const response = await apiClient.post<Song>('/songs', data);
    return response.data as Song;
  },

  async update(id: number, data: UpdateSongData): Promise<Song> {
    const response = await apiClient.put<Song>(`/songs/${id}`, data);
    return response.data as Song;
  },

  async delete(id: number): Promise<void> {
    await apiClient.delete(`/songs/${id}`);
  },

  async getStats(): Promise<SongStats> {
    const response = await apiClient.get<SongStats>('/songs/stats');
    return response.data as SongStats;
  },

  async getKeys(): Promise<string[]> {
    const response = await apiClient.get<string[]>('/songs/keys');
    return response.data as string[];
  },

  async exportCSV(): Promise<void> {
    const response = await fetch(`${API_BASE}/songs/export`, {
      method: 'GET',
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
    a.download = `cantari-${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();

    // Cleanup
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  },

  // Categories
  async getAllCategories(): Promise<SongCategory[]> {
    const response = await apiClient.get<SongCategory[]>('/songs/categories');
    return response.data as SongCategory[];
  },

  async getCategoryById(id: number): Promise<SongCategory> {
    const response = await apiClient.get<SongCategory>(`/songs/categories/${id}`);
    return response.data as SongCategory;
  },

  async createCategory(name: string): Promise<SongCategory> {
    const response = await apiClient.post<SongCategory>('/songs/categories', { name });
    return response.data as SongCategory;
  },

  async updateCategory(id: number, name: string): Promise<SongCategory> {
    const response = await apiClient.put<SongCategory>(`/songs/categories/${id}`, { name });
    return response.data as SongCategory;
  },

  async deleteCategory(id: number): Promise<void> {
    await apiClient.delete(`/songs/categories/${id}`);
  },
};

// Helper functions for labels
export function getCategoryLabel(categoryName: string | undefined): string {
  if (!categoryName) return 'Fără categorie';
  return categoryName;
}

// Musical keys (for key selection)
export const MUSICAL_KEYS_SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const MUSICAL_KEYS_FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
export const MUSICAL_KEYS_ALL = [...new Set([...MUSICAL_KEYS_SHARPS, ...MUSICAL_KEYS_FLATS])].sort();

// Time signatures
export const TIME_SIGNATURES = ['2/4', '3/4', '4/4', '5/4', '6/8', '9/8', '12/8'];
