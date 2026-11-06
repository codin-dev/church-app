import {
  SongRepository,
  Song,
  SongCategory,
  CreateSongData,
  UpdateSongData,
  SongFilters,
} from '../repositories/SongRepository';
import { AuditSource, withAuditActor } from '../audit/actor';

export class SongService {
  private songRepository: SongRepository;

  constructor() {
    this.songRepository = new SongRepository();
  }

  /**
   * Get all songs with filters
   */
  async getAll(filters: SongFilters): Promise<{ items: Song[]; total: number }> {
    return await this.songRepository.getAll(filters);
  }

  /**
   * Get song by ID
   */
  async getById(id: number): Promise<Song> {
    const song = await this.songRepository.getById(id);
    if (!song) {
      throw new Error('Song not found');
    }
    return song;
  }

  /**
   * Get song by ID with transposed chords
   * Note: Transposition is now handled client-side on ChordPro format
   */
  async getByIdWithTranspose(id: number, _targetKey?: string): Promise<Song> {
    // Just return the song - transposition happens client-side now
    return await this.getById(id);
  }

  /**
   * Create new song
   */
  async create(data: CreateSongData, userId: number, source?: AuditSource): Promise<Song> {
    const songData: CreateSongData = {
      ...data,
      created_by: userId,
    };

    return await withAuditActor({ userId, source }, client => this.songRepository.create(songData, client));
  }

  /**
   * Update song
   */
  async update(id: number, data: UpdateSongData, userId: number, source?: AuditSource): Promise<Song> {
    // Check if song exists
    await this.getById(id);

    const updateData: UpdateSongData = {
      ...data,
      updated_by: userId,
    };

    const updated = await withAuditActor({ userId, source }, client =>
      this.songRepository.update(id, updateData, client)
    );
    if (!updated) {
      throw new Error('Failed to update song');
    }

    return updated;
  }

  /**
   * Delete song (soft delete)
   */
  async delete(id: number, userId: number): Promise<void> {
    // Check if song exists
    await this.getById(id);

    const deleted = await withAuditActor({ userId }, client => this.songRepository.delete(id, userId, client));
    if (!deleted) {
      throw new Error('Failed to delete song');
    }
  }

  /**
   * Get all unique keys used in songs
   */
  async getUniqueKeys(): Promise<string[]> {
    return await this.songRepository.getUniqueKeys();
  }

  /**
   * Get song statistics
   */
  async getStats(): Promise<{
    total: number;
    by_category: { category: string; count: number }[];
    by_key: { key: string; count: number }[];
  }> {
    return await this.songRepository.getStats();
  }

  /**
   * Export all songs (for CSV/Excel)
   */
  async exportAll(): Promise<Song[]> {
    const result = await this.songRepository.getAll({
      page: 1,
      limit: 10000, // Get all songs
      sortField: 'title',
      sortDirection: 'asc',
    });
    return result.items;
  }

  // === Categories ===

  /**
   * Get all categories
   */
  async getAllCategories(): Promise<SongCategory[]> {
    return await this.songRepository.getAllCategories();
  }

  /**
   * Get category by ID
   */
  async getCategoryById(id: number): Promise<SongCategory> {
    const category = await this.songRepository.getCategoryById(id);
    if (!category) {
      throw new Error('Category not found');
    }
    return category;
  }

  /**
   * Create new category
   */
  async createCategory(name: string, userId: number): Promise<SongCategory> {
    // Validate name
    if (!name || name.trim().length === 0) {
      throw new Error('Category name is required');
    }

    return await withAuditActor({ userId }, client =>
      this.songRepository.createCategory(name.trim(), userId, client)
    );
  }

  /**
   * Update category
   */
  async updateCategory(id: number, name: string, userId: number): Promise<SongCategory> {
    // Check if category exists
    await this.getCategoryById(id);

    // Validate name
    if (!name || name.trim().length === 0) {
      throw new Error('Category name is required');
    }

    const updated = await withAuditActor({ userId }, client =>
      this.songRepository.updateCategory(id, name.trim(), client)
    );
    if (!updated) {
      throw new Error('Failed to update category');
    }

    return updated;
  }

  /**
   * Delete category (only custom categories)
   */
  async deleteCategory(id: number, userId: number): Promise<void> {
    // Check if category exists and is custom
    const category = await this.getCategoryById(id);
    if (category.is_predefined) {
      throw new Error('Cannot delete predefined category');
    }

    const deleted = await withAuditActor({ userId }, client => this.songRepository.deleteCategory(id, client));
    if (!deleted) {
      throw new Error('Failed to delete category');
    }
  }
}
