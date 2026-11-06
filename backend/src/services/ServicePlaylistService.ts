import {
  ServicePlaylistRepository,
  ServicePlaylist,
  ServicePlaylistWithSongs,
  CreateServicePlaylistData,
  UpdateServicePlaylistData,
  TopSongStats,
} from '../repositories/ServicePlaylistRepository';

export class ServicePlaylistService {
  private repository: ServicePlaylistRepository;

  constructor() {
    this.repository = new ServicePlaylistRepository();
  }

  /**
   * Get active playlist
   */
  async getActive(): Promise<ServicePlaylistWithSongs | null> {
    return await this.repository.getActive();
  }

  /**
   * Get playlist by ID
   */
  async getById(id: number): Promise<ServicePlaylistWithSongs> {
    const playlist = await this.repository.getById(id);
    if (!playlist) {
      throw new Error('Playlist not found');
    }
    return playlist;
  }

  /**
   * Get archived playlists
   */
  async getAllArchived(limit?: number): Promise<ServicePlaylist[]> {
    return await this.repository.getAllArchived(limit);
  }

  /**
   * Create new playlist
   */
  async create(data: CreateServicePlaylistData, isActive: boolean = true): Promise<ServicePlaylist> {
    // Validate date
    if (!(data.service_date instanceof Date) || isNaN(data.service_date.getTime())) {
      throw new Error('Invalid service date');
    }

    return await this.repository.create(data, isActive);
  }

  /**
   * Update playlist metadata
   */
  async update(id: number, data: UpdateServicePlaylistData): Promise<ServicePlaylist> {
    // Check if playlist exists
    await this.getById(id);

    // Validate date if provided
    if (data.service_date && (!(data.service_date instanceof Date) || isNaN(data.service_date.getTime()))) {
      throw new Error('Invalid service date');
    }

    const updated = await this.repository.update(id, data);
    if (!updated) {
      throw new Error('Failed to update playlist');
    }

    return updated;
  }

  /**
   * Archive current active playlist and create new one
   * Returns the new playlist
   */
  async archiveAndCreateNew(data: CreateServicePlaylistData): Promise<ServicePlaylist> {
    return await this.repository.archiveAndCreateNew(data);
  }

  /**
   * Delete archived playlist
   */
  async delete(id: number): Promise<void> {
    const playlist = await this.repository.getById(id);
    if (!playlist) {
      throw new Error('Playlist not found');
    }

    if (playlist.is_active) {
      throw new Error('Cannot delete active playlist. Archive it first.');
    }

    const deleted = await this.repository.delete(id);
    if (!deleted) {
      throw new Error('Failed to delete playlist');
    }
  }

  /**
   * Add song to playlist
   */
  async addSong(playlistId: number, songId: number, userId: number): Promise<void> {
    // Check if playlist exists
    await this.getById(playlistId);

    await this.repository.addSong(playlistId, songId, userId);
  }

  /**
   * Remove song from playlist
   */
  async removeSong(playlistId: number, songId: number): Promise<void> {
    const removed = await this.repository.removeSong(playlistId, songId);
    if (!removed) {
      throw new Error('Song not found in playlist');
    }
  }

  /**
   * Reorder songs in playlist
   */
  async reorderSongs(playlistId: number, songOrders: Array<{ song_id: number; order_index: number }>): Promise<void> {
    await this.repository.reorderSongs(playlistId, songOrders);
  }

  /**
   * Get top songs statistics
   */
  async getTopSongs(limit?: number): Promise<TopSongStats[]> {
    return await this.repository.getTopSongs(limit);
  }

  /**
   * Generate smart playlist name based on current date
   * Logic:
   * - Monday/Tuesday/Wednesday → "Miercuri [date]"
   * - Thursday/Friday/Saturday/Sunday → "Duminică [date]"
   */
  generatePlaylistName(referenceDate: Date = new Date()): string {
    const dayOfWeek = referenceDate.getDay(); // 0 = Sunday, 1 = Monday, ..., 6 = Saturday

    let targetDate: Date;
    let dayName: string;

    // Monday (1), Tuesday (2), Wednesday (3) → next Wednesday
    if (dayOfWeek >= 1 && dayOfWeek <= 3) {
      dayName = 'Miercuri';
      // Calculate days until next Wednesday (3)
      const daysUntilWednesday = (3 - dayOfWeek + 7) % 7 || 7;
      targetDate = new Date(referenceDate);
      targetDate.setDate(referenceDate.getDate() + daysUntilWednesday);
    }
    // Thursday (4), Friday (5), Saturday (6), Sunday (0) → next Sunday
    else {
      dayName = 'Duminică';
      // Calculate days until next Sunday (0)
      let daysUntilSunday: number;
      if (dayOfWeek === 0) {
        // If today is Sunday, target is today
        daysUntilSunday = 0;
      } else {
        daysUntilSunday = 7 - dayOfWeek;
      }
      targetDate = new Date(referenceDate);
      targetDate.setDate(referenceDate.getDate() + daysUntilSunday);
    }

    // Format date as "DD.MM.YYYY"
    const day = targetDate.getDate().toString().padStart(2, '0');
    const month = (targetDate.getMonth() + 1).toString().padStart(2, '0');
    const year = targetDate.getFullYear();

    return `${dayName} ${day}.${month}.${year}`;
  }

  /**
   * Get suggested service date based on current date
   */
  getSuggestedServiceDate(referenceDate: Date = new Date()): Date {
    const dayOfWeek = referenceDate.getDay();

    let targetDate: Date;

    // Monday (1), Tuesday (2), Wednesday (3) → next Wednesday
    if (dayOfWeek >= 1 && dayOfWeek <= 3) {
      const daysUntilWednesday = (3 - dayOfWeek + 7) % 7 || 7;
      targetDate = new Date(referenceDate);
      targetDate.setDate(referenceDate.getDate() + daysUntilWednesday);
    }
    // Thursday (4), Friday (5), Saturday (6), Sunday (0) → next Sunday
    else {
      let daysUntilSunday: number;
      if (dayOfWeek === 0) {
        daysUntilSunday = 0;
      } else {
        daysUntilSunday = 7 - dayOfWeek;
      }
      targetDate = new Date(referenceDate);
      targetDate.setDate(referenceDate.getDate() + daysUntilSunday);
    }

    return targetDate;
  }
}
