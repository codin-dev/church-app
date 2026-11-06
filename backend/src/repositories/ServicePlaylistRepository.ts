import { pool } from '../config/database';

export interface ServicePlaylist {
  id: number;
  name: string;
  service_date: Date;
  is_active: boolean;
  notes?: string;
  created_by: number;
  created_at: Date;
  updated_at: Date;
  archived_at?: Date;
}

export interface ServicePlaylistSong {
  id: number;
  playlist_id: number;
  song_id: number;
  order_index: number;
  added_by: number;
  added_at: Date;
}

export interface ServicePlaylistWithSongs extends ServicePlaylist {
  songs: Array<{
    id: number;
    song_id: number;
    order_index: number;
    title: string;
    number?: string;
    author?: string;
    original_key?: string;
    added_by: number;
    added_at: Date;
  }>;
}

export interface CreateServicePlaylistData {
  name: string;
  service_date: Date;
  notes?: string;
  created_by: number;
}

export interface UpdateServicePlaylistData {
  name?: string;
  service_date?: Date;
  notes?: string;
}

export interface TopSongStats {
  song_id: number;
  title: string;
  number?: string;
  author?: string;
  count: number;
}

export class ServicePlaylistRepository {
  /**
   * Get active playlist with songs
   */
  async getActive(): Promise<ServicePlaylistWithSongs | null> {
    const result = await pool.query(
      `SELECT
        p.*,
        json_agg(
          json_build_object(
            'id', ps.id,
            'song_id', ps.song_id,
            'order_index', ps.order_index,
            'title', s.title,
            'number', s.number,
            'author', s.author,
            'original_key', s.original_key,
            'added_by', ps.added_by,
            'added_at', ps.added_at
          ) ORDER BY ps.order_index
        ) FILTER (WHERE ps.id IS NOT NULL) as songs
      FROM service_playlists p
      LEFT JOIN service_playlist_songs ps ON p.id = ps.playlist_id
      LEFT JOIN songs s ON ps.song_id = s.id AND s.deleted_at IS NULL
      WHERE p.is_active = true
      GROUP BY p.id`,
    );

    if (result.rows.length === 0) return null;

    return {
      ...result.rows[0],
      songs: result.rows[0].songs || [],
    };
  }

  /**
   * Get playlist by ID with songs
   */
  async getById(id: number): Promise<ServicePlaylistWithSongs | null> {
    const result = await pool.query(
      `SELECT
        p.*,
        json_agg(
          json_build_object(
            'id', ps.id,
            'song_id', ps.song_id,
            'order_index', ps.order_index,
            'title', s.title,
            'number', s.number,
            'author', s.author,
            'original_key', s.original_key,
            'added_by', ps.added_by,
            'added_at', ps.added_at
          ) ORDER BY ps.order_index
        ) FILTER (WHERE ps.id IS NOT NULL) as songs
      FROM service_playlists p
      LEFT JOIN service_playlist_songs ps ON p.id = ps.playlist_id
      LEFT JOIN songs s ON ps.song_id = s.id AND s.deleted_at IS NULL
      WHERE p.id = $1
      GROUP BY p.id`,
      [id],
    );

    if (result.rows.length === 0) return null;

    return {
      ...result.rows[0],
      songs: result.rows[0].songs || [],
    };
  }

  /**
   * Get all archived playlists (without songs)
   */
  async getAllArchived(limit: number = 50): Promise<ServicePlaylist[]> {
    const result = await pool.query(
      `SELECT * FROM service_playlists
      WHERE archived_at IS NOT NULL
      ORDER BY service_date DESC, created_at DESC
      LIMIT $1`,
      [limit],
    );

    return result.rows;
  }

  /**
   * Create new playlist
   * If is_active is true, deactivates all other playlists first
   */
  async create(data: CreateServicePlaylistData, isActive: boolean = true): Promise<ServicePlaylist> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // If this should be active, deactivate all others
      if (isActive) {
        await client.query('UPDATE service_playlists SET is_active = false WHERE is_active = true');
      }

      const result = await client.query(
        `INSERT INTO service_playlists (name, service_date, notes, is_active, created_by)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING *`,
        [data.name, data.service_date, data.notes, isActive, data.created_by],
      );

      await client.query('COMMIT');
      return result.rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Update playlist metadata
   */
  async update(id: number, data: UpdateServicePlaylistData): Promise<ServicePlaylist | null> {
    const fields: string[] = [];
    const values: any[] = [];
    let paramCount = 1;

    if (data.name !== undefined) {
      fields.push(`name = $${paramCount++}`);
      values.push(data.name);
    }
    if (data.service_date !== undefined) {
      fields.push(`service_date = $${paramCount++}`);
      values.push(data.service_date);
    }
    if (data.notes !== undefined) {
      fields.push(`notes = $${paramCount++}`);
      values.push(data.notes);
    }

    if (fields.length === 0) {
      return this.getById(id);
    }

    fields.push(`updated_at = CURRENT_TIMESTAMP`);
    values.push(id);

    const result = await pool.query(
      `UPDATE service_playlists SET ${fields.join(', ')}
      WHERE id = $${paramCount}
      RETURNING *`,
      values,
    );

    return result.rows[0] || null;
  }

  /**
   * Archive current active playlist and create new one
   * Returns the new playlist
   */
  async archiveAndCreateNew(data: CreateServicePlaylistData): Promise<ServicePlaylist> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Archive current active playlist
      await client.query(
        `UPDATE service_playlists
        SET is_active = false, archived_at = CURRENT_TIMESTAMP
        WHERE is_active = true`,
      );

      // Create new active playlist
      const result = await client.query(
        `INSERT INTO service_playlists (name, service_date, notes, is_active, created_by)
        VALUES ($1, $2, $3, true, $4)
        RETURNING *`,
        [data.name, data.service_date, data.notes, data.created_by],
      );

      await client.query('COMMIT');
      return result.rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Delete playlist (only if not active)
   */
  async delete(id: number): Promise<boolean> {
    const result = await pool.query(
      'DELETE FROM service_playlists WHERE id = $1 AND is_active = false',
      [id],
    );

    return result.rowCount !== null && result.rowCount > 0;
  }

  // ===== Playlist Songs Operations =====

  /**
   * Add song to playlist
   */
  async addSong(playlistId: number, songId: number, userId: number): Promise<ServicePlaylistSong> {
    // Get max order_index for this playlist
    const maxResult = await pool.query(
      'SELECT COALESCE(MAX(order_index), -1) as max_order FROM service_playlist_songs WHERE playlist_id = $1',
      [playlistId],
    );

    const nextOrder = maxResult.rows[0].max_order + 1;

    const result = await pool.query(
      `INSERT INTO service_playlist_songs (playlist_id, song_id, order_index, added_by)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (playlist_id, song_id) DO NOTHING
      RETURNING *`,
      [playlistId, songId, nextOrder, userId],
    );

    if (result.rows.length === 0) {
      throw new Error('Song already in playlist');
    }

    return result.rows[0];
  }

  /**
   * Remove song from playlist
   */
  async removeSong(playlistId: number, songId: number): Promise<boolean> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Get the order_index of the song being removed
      const removedResult = await client.query(
        'SELECT order_index FROM service_playlist_songs WHERE playlist_id = $1 AND song_id = $2',
        [playlistId, songId],
      );

      if (removedResult.rows.length === 0) {
        await client.query('ROLLBACK');
        return false;
      }

      const removedOrder = removedResult.rows[0].order_index;

      // Delete the song
      await client.query(
        'DELETE FROM service_playlist_songs WHERE playlist_id = $1 AND song_id = $2',
        [playlistId, songId],
      );

      // Reorder remaining songs
      await client.query(
        `UPDATE service_playlist_songs
        SET order_index = order_index - 1
        WHERE playlist_id = $1 AND order_index > $2`,
        [playlistId, removedOrder],
      );

      await client.query('COMMIT');
      return true;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Reorder songs in playlist
   * @param playlistId - Playlist ID
   * @param songOrders - Array of { song_id, order_index } objects
   */
  async reorderSongs(playlistId: number, songOrders: Array<{ song_id: number; order_index: number }>): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Update each song's order_index
      for (const { song_id, order_index } of songOrders) {
        await client.query(
          `UPDATE service_playlist_songs
          SET order_index = $1
          WHERE playlist_id = $2 AND song_id = $3`,
          [order_index, playlistId, song_id],
        );
      }

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Get top songs statistics
   * Returns songs ordered by how many times they appear in archived playlists
   */
  async getTopSongs(limit: number = 20): Promise<TopSongStats[]> {
    const result = await pool.query(
      `SELECT
        s.id as song_id,
        s.title,
        s.number,
        s.author,
        COUNT(ps.id) as count
      FROM songs s
      INNER JOIN service_playlist_songs ps ON s.id = ps.song_id
      INNER JOIN service_playlists p ON ps.playlist_id = p.id
      WHERE p.archived_at IS NOT NULL
        AND s.deleted_at IS NULL
      GROUP BY s.id, s.title, s.number, s.author
      ORDER BY count DESC, s.title ASC
      LIMIT $1`,
      [limit],
    );

    return result.rows;
  }
}
