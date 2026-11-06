import { Router } from 'express';
import { ServicePlaylistController } from '../controllers/ServicePlaylistController';
import { authenticate, authorize } from '../middleware/auth';

const router = Router();
const controller = new ServicePlaylistController();

// === Utility Routes (place first) ===

// GET /api/v1/service-playlists/suggest-name - Get suggested playlist name
router.get(
  '/suggest-name',
  authenticate,
  authorize('view_songs'),
  controller.suggestName
);

// GET /api/v1/service-playlists/stats/top-songs - Get top songs statistics
router.get(
  '/stats/top-songs',
  authenticate,
  authorize('view_songs'),
  controller.getTopSongs
);

// GET /api/v1/service-playlists/archived - Get archived playlists
router.get(
  '/archived',
  authenticate,
  authorize('view_songs'),
  controller.getAllArchived
);

// GET /api/v1/service-playlists/active - Get active playlist
router.get(
  '/active',
  authenticate,
  authorize('view_songs'),
  controller.getActive
);

// POST /api/v1/service-playlists/archive-and-create - Archive current and create new
router.post(
  '/archive-and-create',
  authenticate,
  authorize('manage_songs'),
  controller.archiveAndCreateNew
);

// === Playlist CRUD Routes ===

// GET /api/v1/service-playlists/:id - Get playlist by ID
router.get(
  '/:id',
  authenticate,
  authorize('view_songs'),
  controller.getById
);

// POST /api/v1/service-playlists - Create new playlist
router.post(
  '/',
  authenticate,
  authorize('manage_songs'),
  controller.create
);

// PUT /api/v1/service-playlists/:id - Update playlist metadata
router.put(
  '/:id',
  authenticate,
  authorize('manage_songs'),
  controller.update
);

// DELETE /api/v1/service-playlists/:id - Delete archived playlist
router.delete(
  '/:id',
  authenticate,
  authorize('manage_songs'),
  controller.delete
);

// === Playlist Songs Routes ===

// POST /api/v1/service-playlists/:id/songs - Add song to playlist
router.post(
  '/:id/songs',
  authenticate,
  authorize('manage_songs'),
  controller.addSong
);

// DELETE /api/v1/service-playlists/:id/songs/:songId - Remove song from playlist
router.delete(
  '/:id/songs/:songId',
  authenticate,
  authorize('manage_songs'),
  controller.removeSong
);

// PUT /api/v1/service-playlists/:id/reorder - Reorder songs in playlist
router.put(
  '/:id/reorder',
  authenticate,
  authorize('manage_songs'),
  controller.reorderSongs
);

export default router;
