import { api as apiClient } from '../api';

export interface ServicePlaylist {
  id: number;
  name: string;
  service_date: string;
  is_active: boolean;
  notes?: string;
  created_by: number;
  created_at: string;
  updated_at: string;
  archived_at?: string;
}

export interface ServicePlaylistSong {
  id: number;
  song_id: number;
  order_index: number;
  title: string;
  number?: string;
  author?: string;
  original_key?: string;
  added_by: number;
  added_at: string;
}

export interface ServicePlaylistWithSongs extends ServicePlaylist {
  songs: ServicePlaylistSong[];
}

export interface CreateServicePlaylistData {
  name: string;
  service_date: string; // YYYY-MM-DD format
  notes?: string;
}

export interface UpdateServicePlaylistData {
  name?: string;
  service_date?: string; // YYYY-MM-DD format
  notes?: string;
}

export interface TopSongStats {
  song_id: number;
  title: string;
  number?: string;
  author?: string;
  count: number;
}

export interface PlaylistNameSuggestion {
  name: string;
  service_date: string; // YYYY-MM-DD format
}

// API functions
export const servicePlaylistsApi = {
  /**
   * Get active playlist with songs
   */
  async getActive(): Promise<ServicePlaylistWithSongs | null> {
    try {
      const response = await apiClient.get<ServicePlaylistWithSongs>('/service-playlists/active');
      return response.data as ServicePlaylistWithSongs;
    } catch (error: any) {
      if (error.response?.status === 404) {
        return null;
      }
      throw error;
    }
  },

  /**
   * Get playlist by ID with songs
   */
  async getById(id: number): Promise<ServicePlaylistWithSongs> {
    const response = await apiClient.get<ServicePlaylistWithSongs>(`/service-playlists/${id}`);
    return response.data as ServicePlaylistWithSongs;
  },

  /**
   * Get all archived playlists
   */
  async getAllArchived(limit?: number): Promise<ServicePlaylist[]> {
    const params = limit ? `?limit=${limit}` : '';
    const response = await apiClient.get<ServicePlaylist[]>(`/service-playlists/archived${params}`);
    return response.data as ServicePlaylist[];
  },

  /**
   * Create new playlist
   */
  async create(data: CreateServicePlaylistData): Promise<ServicePlaylist> {
    const response = await apiClient.post<ServicePlaylist>('/service-playlists', data);
    return response.data as ServicePlaylist;
  },

  /**
   * Update playlist metadata
   */
  async update(id: number, data: UpdateServicePlaylistData): Promise<ServicePlaylist> {
    const response = await apiClient.put<ServicePlaylist>(`/service-playlists/${id}`, data);
    return response.data as ServicePlaylist;
  },

  /**
   * Archive current active playlist and create new one
   */
  async archiveAndCreateNew(data: CreateServicePlaylistData): Promise<ServicePlaylist> {
    const response = await apiClient.post<ServicePlaylist>('/service-playlists/archive-and-create', data);
    return response.data as ServicePlaylist;
  },

  /**
   * Delete archived playlist
   */
  async delete(id: number): Promise<void> {
    await apiClient.delete(`/service-playlists/${id}`);
  },

  /**
   * Add song to playlist
   */
  async addSong(playlistId: number, songId: number): Promise<ServicePlaylistWithSongs> {
    const response = await apiClient.post<ServicePlaylistWithSongs>(
      `/service-playlists/${playlistId}/songs`,
      { song_id: songId }
    );
    return response.data as ServicePlaylistWithSongs;
  },

  /**
   * Remove song from playlist
   */
  async removeSong(playlistId: number, songId: number): Promise<ServicePlaylistWithSongs> {
    const response = await apiClient.delete<ServicePlaylistWithSongs>(
      `/service-playlists/${playlistId}/songs/${songId}`
    );
    return response.data as ServicePlaylistWithSongs;
  },

  /**
   * Reorder songs in playlist
   * @param playlistId - Playlist ID
   * @param songOrders - Array of { song_id, order_index } objects
   */
  async reorderSongs(
    playlistId: number,
    songOrders: Array<{ song_id: number; order_index: number }>
  ): Promise<ServicePlaylistWithSongs> {
    const response = await apiClient.put<ServicePlaylistWithSongs>(
      `/service-playlists/${playlistId}/reorder`,
      { song_orders: songOrders }
    );
    return response.data as ServicePlaylistWithSongs;
  },

  /**
   * Get top songs statistics
   */
  async getTopSongs(limit?: number): Promise<TopSongStats[]> {
    const params = limit ? `?limit=${limit}` : '';
    const response = await apiClient.get<TopSongStats[]>(`/service-playlists/stats/top-songs${params}`);
    return response.data as TopSongStats[];
  },

  /**
   * Get suggested playlist name based on current date
   */
  async suggestName(date?: string): Promise<PlaylistNameSuggestion> {
    const params = date ? `?date=${date}` : '';
    const response = await apiClient.get<PlaylistNameSuggestion>(`/service-playlists/suggest-name${params}`);
    return response.data as PlaylistNameSuggestion;
  },
};
