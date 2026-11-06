import { Router } from 'express';
import { SongController } from '../controllers/SongController';
import { authenticate, authorize, requireAdmin } from '../middleware/auth';
import { validate } from '../middleware/validation';
import { HistoryController } from '../controllers/HistoryController';
import { historyValidators } from './historyValidators';

const router = Router();
const songController = new SongController();
const historyController = new HistoryController();

// GET /api/v1/songs/:id/history - Who changed what on the song (administrators only)
router.get(
  '/:id/history',
  authenticate,
  requireAdmin,
  validate(historyValidators),
  historyController.forSong
);

// === Categories Routes (placed first to avoid conflicts with /:id) ===

// GET /api/v1/songs/categories - Get all categories
router.get(
  '/categories',
  authenticate,
  authorize('view_songs'),
  songController.getAllCategories
);

// POST /api/v1/songs/categories - Create new category
router.post(
  '/categories',
  authenticate,
  authorize('manage_song_categories'),
  songController.createCategory
);

// GET /api/v1/songs/categories/:id - Get category by ID
router.get(
  '/categories/:id',
  authenticate,
  authorize('view_songs'),
  songController.getCategoryById
);

// PUT /api/v1/songs/categories/:id - Update category
router.put(
  '/categories/:id',
  authenticate,
  authorize('manage_song_categories'),
  songController.updateCategory
);

// DELETE /api/v1/songs/categories/:id - Delete category
router.delete(
  '/categories/:id',
  authenticate,
  authorize('manage_song_categories'),
  songController.deleteCategory
);

// === Songs Routes ===

// GET /api/v1/songs/stats - Get song statistics
router.get(
  '/stats',
  authenticate,
  authorize('view_songs'),
  songController.getStats
);

// GET /api/v1/songs/keys - Get all unique keys
router.get(
  '/keys',
  authenticate,
  authorize('view_songs'),
  songController.getKeys
);

// GET /api/v1/songs/export - Export all songs to CSV
router.get(
  '/export',
  authenticate,
  authorize('view_songs'),
  songController.exportAll
);

// POST /api/v1/songs/export/chordpro - Export multiple songs to ChordPro format
router.post(
  '/export/chordpro',
  authenticate,
  authorize('view_songs'),
  songController.exportSongsToChordPro
);

// === ChordPro Editor Routes ===

// POST /api/v1/songs/chordpro/parse - Parse ChordPro live for preview
router.post(
  '/chordpro/parse',
  authenticate,
  authorize('view_songs'),
  songController.parseChordProLive
);

// POST /api/v1/songs/chordpro/validate - Validate ChordPro syntax
router.post(
  '/chordpro/validate',
  authenticate,
  authorize('view_songs'),
  songController.validateChordProSyntax
);

// GET /api/v1/songs - Get all songs (with filters)
router.get(
  '/',
  authenticate,
  authorize('view_songs'),
  songController.getAll
);

// GET /api/v1/songs/:id/export/chordpro - Export single song to ChordPro format
router.get(
  '/:id/export/chordpro',
  authenticate,
  authorize('view_songs'),
  songController.exportSongToChordPro
);

// GET /api/v1/songs/:id/export/pdf - Export single song to PDF format
router.get(
  '/:id/export/pdf',
  authenticate,
  authorize('view_songs'),
  songController.exportSongToPdf
);

// GET /api/v1/songs/:id/export/opensong - Export single song to OpenSong XML format
router.get(
  '/:id/export/opensong',
  authenticate,
  authorize('view_songs'),
  songController.exportSongToOpenSong
);

// POST /api/v1/songs/import/opensong - Import song from OpenSong XML format
router.post(
  '/import/opensong',
  authenticate,
  authorize('manage_songs'),
  songController.importSongFromOpenSong
);

// GET /api/v1/songs/:id/chordpro - Get ChordPro source for editing
router.get(
  '/:id/chordpro',
  authenticate,
  authorize('view_songs'),
  songController.getChordProSource
);

// PUT /api/v1/songs/:id/chordpro - Update ChordPro source
router.put(
  '/:id/chordpro',
  authenticate,
  authorize('manage_songs'),
  songController.updateChordProSource
);

// GET /api/v1/songs/:id - Get song by ID (with optional transpose)
router.get(
  '/:id',
  authenticate,
  authorize('view_songs'),
  songController.getById
);

// POST /api/v1/songs - Create new song
router.post(
  '/',
  authenticate,
  authorize('manage_songs'),
  songController.create
);

// PUT /api/v1/songs/:id - Update song
router.put(
  '/:id',
  authenticate,
  authorize('manage_songs'),
  songController.update
);

// DELETE /api/v1/songs/:id - Delete song (soft delete)
router.delete(
  '/:id',
  authenticate,
  authorize('manage_songs'),
  songController.delete
);

// === Song AI Chat Routes ===

import { SongAIChatController } from '../controllers/SongAIChatController';
const songAIChatController = new SongAIChatController();

// Listing (no songId)
router.post('/ai-chat/listing/chat', authenticate, authorize('view_songs'), songAIChatController.chatListing);
router.get('/ai-chat/:module/history', authenticate, authorize('view_songs'), songAIChatController.getHistory);
router.post('/ai-chat/:module/save', authenticate, authorize('view_songs'), songAIChatController.saveMessage);
router.delete('/ai-chat/:module/history', authenticate, authorize('view_songs'), songAIChatController.clearHistory);

// View (with songId)
router.post('/:id/ai-chat/view/chat', authenticate, authorize('view_songs'), songAIChatController.chatView);
router.get('/:id/ai-chat/:module/history', authenticate, authorize('view_songs'), songAIChatController.getHistory);
router.post('/:id/ai-chat/:module/save', authenticate, authorize('view_songs'), songAIChatController.saveMessage);
router.delete('/:id/ai-chat/:module/history', authenticate, authorize('view_songs'), songAIChatController.clearHistory);

// Edit (with songId, requires manage_songs)
router.post('/:id/ai-chat/edit/chat', authenticate, authorize('manage_songs'), songAIChatController.chatEdit);

export default router;
