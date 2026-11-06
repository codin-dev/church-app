import { Response } from 'express';
import { AuthenticatedRequest } from '../types';
import { ServicePlaylistService } from '../services/ServicePlaylistService';
import { asyncHandler } from '../middleware/errorHandler';
import { Logger } from '../utils/logger';

const logger = new Logger('ServicePlaylistController');

export class ServicePlaylistController {
  private service: ServicePlaylistService;

  constructor() {
    this.service = new ServicePlaylistService();
  }

  /**
   * GET /api/v1/service-playlists/active
   * Get active playlist with songs
   */
  getActive = asyncHandler(async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const playlist = await this.service.getActive();

    if (!playlist) {
      res.status(404).json({
        success: false,
        error: 'No active playlist found',
      });
      return;
    }

    logger.info('Active playlist retrieved', {
      playlistId: playlist.id,
      userId: req.user!.id,
    });

    res.json({ success: true, data: playlist });
  });

  /**
   * GET /api/v1/service-playlists/:id
   * Get playlist by ID with songs
   */
  getById = asyncHandler(async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { id } = req.params;

    const playlist = await this.service.getById(parseInt(id, 10));

    logger.info('Playlist retrieved', {
      playlistId: playlist.id,
      userId: req.user!.id,
    });

    res.json({ success: true, data: playlist });
  });

  /**
   * GET /api/v1/service-playlists/archived
   * Get archived playlists
   */
  getAllArchived = asyncHandler(async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;

    const playlists = await this.service.getAllArchived(limit);

    logger.info('Archived playlists retrieved', {
      count: playlists.length,
      userId: req.user!.id,
    });

    res.json({ success: true, data: playlists });
  });

  /**
   * POST /api/v1/service-playlists
   * Create new playlist
   */
  create = asyncHandler(async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { name, service_date, notes } = req.body;

    if (!name || !service_date) {
      res.status(400).json({
        success: false,
        error: 'Name and service_date are required',
      });
      return;
    }

    const playlist = await this.service.create(
      {
        name,
        service_date: new Date(service_date),
        notes,
        created_by: req.user!.id,
      },
      true, // Set as active
    );

    logger.info('Playlist created', {
      playlistId: playlist.id,
      name: playlist.name,
      userId: req.user!.id,
    });

    res.status(201).json({ success: true, data: playlist });
  });

  /**
   * PUT /api/v1/service-playlists/:id
   * Update playlist metadata
   */
  update = asyncHandler(async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { id } = req.params;
    const { name, service_date, notes } = req.body;

    const updateData: any = {};
    if (name !== undefined) updateData.name = name;
    if (service_date !== undefined) updateData.service_date = new Date(service_date);
    if (notes !== undefined) updateData.notes = notes;

    const playlist = await this.service.update(parseInt(id, 10), updateData);

    logger.info('Playlist updated', {
      playlistId: playlist.id,
      userId: req.user!.id,
    });

    res.json({ success: true, data: playlist });
  });

  /**
   * POST /api/v1/service-playlists/archive-and-create
   * Archive current active playlist and create new one
   */
  archiveAndCreateNew = asyncHandler(async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { name, service_date, notes } = req.body;

    if (!name || !service_date) {
      res.status(400).json({
        success: false,
        error: 'Name and service_date are required',
      });
      return;
    }

    const playlist = await this.service.archiveAndCreateNew({
      name,
      service_date: new Date(service_date),
      notes,
      created_by: req.user!.id,
    });

    logger.info('Playlist archived and new one created', {
      playlistId: playlist.id,
      name: playlist.name,
      userId: req.user!.id,
    });

    res.status(201).json({ success: true, data: playlist });
  });

  /**
   * DELETE /api/v1/service-playlists/:id
   * Delete archived playlist
   */
  delete = asyncHandler(async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { id } = req.params;

    await this.service.delete(parseInt(id, 10));

    logger.info('Playlist deleted', {
      playlistId: id,
      userId: req.user!.id,
    });

    res.json({ success: true, message: 'Playlist deleted successfully' });
  });

  /**
   * POST /api/v1/service-playlists/:id/songs
   * Add song to playlist
   */
  addSong = asyncHandler(async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { id } = req.params;
    const { song_id } = req.body;

    if (!song_id) {
      res.status(400).json({
        success: false,
        error: 'song_id is required',
      });
      return;
    }

    await this.service.addSong(parseInt(id, 10), parseInt(song_id, 10), req.user!.id);

    logger.info('Song added to playlist', {
      playlistId: id,
      songId: song_id,
      userId: req.user!.id,
    });

    // Return updated playlist
    const playlist = await this.service.getById(parseInt(id, 10));
    res.json({ success: true, data: playlist });
  });

  /**
   * DELETE /api/v1/service-playlists/:id/songs/:songId
   * Remove song from playlist
   */
  removeSong = asyncHandler(async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { id, songId } = req.params;

    await this.service.removeSong(parseInt(id, 10), parseInt(songId, 10));

    logger.info('Song removed from playlist', {
      playlistId: id,
      songId,
      userId: req.user!.id,
    });

    // Return updated playlist
    const playlist = await this.service.getById(parseInt(id, 10));
    res.json({ success: true, data: playlist });
  });

  /**
   * PUT /api/v1/service-playlists/:id/reorder
   * Reorder songs in playlist
   */
  reorderSongs = asyncHandler(async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { id } = req.params;
    const { song_orders } = req.body;

    if (!Array.isArray(song_orders)) {
      res.status(400).json({
        success: false,
        error: 'song_orders must be an array of {song_id, order_index}',
      });
      return;
    }

    await this.service.reorderSongs(parseInt(id, 10), song_orders);

    logger.info('Playlist songs reordered', {
      playlistId: id,
      userId: req.user!.id,
    });

    // Return updated playlist
    const playlist = await this.service.getById(parseInt(id, 10));
    res.json({ success: true, data: playlist });
  });

  /**
   * GET /api/v1/service-playlists/stats/top-songs
   * Get top songs statistics
   */
  getTopSongs = asyncHandler(async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;

    const topSongs = await this.service.getTopSongs(limit);

    logger.info('Top songs statistics retrieved', {
      count: topSongs.length,
      userId: req.user!.id,
    });

    res.json({ success: true, data: topSongs });
  });

  /**
   * GET /api/v1/service-playlists/suggest-name
   * Get suggested playlist name based on current date
   */
  suggestName = asyncHandler(async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const referenceDate = req.query.date ? new Date(req.query.date as string) : new Date();

    const name = this.service.generatePlaylistName(referenceDate);
    const service_date = this.service.getSuggestedServiceDate(referenceDate);

    res.json({
      success: true,
      data: {
        name,
        service_date: service_date.toISOString().split('T')[0], // YYYY-MM-DD format
      },
    });
  });
}
