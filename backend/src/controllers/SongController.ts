import { Response } from 'express';
import { AuthenticatedRequest } from '../types';
import { SongService } from '../services/SongService';
import { SongExportImportService } from '../services/SongExportImportService';
import { asyncHandler } from '../middleware/errorHandler';
import { Logger } from '../utils/logger';
import { CreateSongData, UpdateSongData } from '../repositories/SongRepository';
import { songToChordPro, songsToChordPro, generateChordProFilename } from '../utils/chordProExport';
import { generateSongPdf, generatePdfFilename } from '../utils/songPdfExport';
import { parseChordPro, validateChordPro } from '../utils/chordProParser';

const logger = new Logger('SongController');

export class SongController {
  private songService: SongService;
  private exportImportService: SongExportImportService;

  constructor() {
    this.songService = new SongService();
    this.exportImportService = new SongExportImportService();
  }

  // GET /api/v1/songs
  getAll = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const {
      page = '1',
      limit = '20',
      search = '',
      category_id,
      original_key,
      has_chords,
      sortField = 'created_at',
      sortDirection = 'desc',
    } = req.query;

    const hasChordsValue = has_chords === 'true' ? true : has_chords === 'false' ? false : undefined;
    console.log('has_chords param:', has_chords, 'parsed:', hasChordsValue);

    const result = await this.songService.getAll({
      page: parseInt(page as string, 10),
      limit: parseInt(limit as string, 10),
      search: search as string,
      category_id: category_id ? parseInt(category_id as string, 10) : undefined,
      original_key: original_key as string,
      has_chords: hasChordsValue,
      sortField: sortField as string,
      sortDirection: sortDirection as 'asc' | 'desc',
    });

    res.json({ success: true, data: result });
  });

  // GET /api/v1/songs/stats
  getStats = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const stats = await this.songService.getStats();
    res.json({ success: true, data: stats });
  });

  // GET /api/v1/songs/keys
  getKeys = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const keys = await this.songService.getUniqueKeys();
    res.json({ success: true, data: keys });
  });

  // GET /api/v1/songs/export
  exportAll = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const songs = await this.songService.exportAll();

    // Convert to CSV format
    const headers = [
      'Titlu',
      'Număr',
      'Gama',
      'Tempo',
      'Măsură',
      'Categorie',
      'Autor',
      'Copyright',
      'Note',
    ];

    const rows = songs.map(song => [
      song.title,
      song.number || '',
      song.original_key || '',
      song.tempo || '',
      song.time_signature || '',
      song.category_name || '',
      song.author || '',
      song.copyright || '',
      song.notes || '',
    ]);

    const csv = [headers, ...rows].map(row => row.map(cell => `"${cell}"`).join(',')).join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="cantari-${new Date().toISOString().split('T')[0]}.csv"`);
    res.send('\uFEFF' + csv); // Add BOM for Excel UTF-8 support
  });

  // GET /api/v1/songs/:id
  getById = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { transpose_to } = req.query;

    let song;
    if (transpose_to) {
      song = await this.songService.getByIdWithTranspose(
        parseInt(id, 10),
        transpose_to as string
      );
    } else {
      song = await this.songService.getById(parseInt(id, 10));
    }

    res.json({ success: true, data: song });
  });

  // POST /api/v1/songs
  create = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const data: CreateSongData = {
      ...req.body,
      created_by: req.user!.id,
    };

    const song = await this.songService.create(data, req.user!.id);

    logger.info('Song created via API', {
      id: song.id,
      title: song.title,
      userId: req.user!.id,
    });

    res.status(201).json({ success: true, data: song });
  });

  // PUT /api/v1/songs/:id
  update = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const data: UpdateSongData = req.body;

    // Capture raw request for error logging (deep clone to prevent tampering)
    const rawRequest = {
      params: { ...req.params },
      body: JSON.parse(JSON.stringify(req.body)), // Deep clone
      userId: req.user?.id,
      timestamp: new Date().toISOString(),
    };

    try {
      const song = await this.songService.update(
        parseInt(id, 10),
        data,
        req.user!.id
      );

      logger.info('Song updated via API', {
        id: song.id,
        title: song.title,
        userId: req.user!.id,
      });

      res.json({ success: true, data: song });
    } catch (error: any) {
      // Log raw request on error
      logger.error('Error updating song', error, rawRequest);
      throw error; // Re-throw to let asyncHandler handle it
    }
  });

  // DELETE /api/v1/songs/:id
  delete = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;

    await this.songService.delete(parseInt(id, 10), req.user!.id);

    logger.info('Song deleted via API', {
      id: parseInt(id, 10),
      userId: req.user!.id,
    });

    res.json({ success: true, message: 'Song deleted successfully' });
  });

  // === Categories ===

  // GET /api/v1/songs/categories
  getAllCategories = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const categories = await this.songService.getAllCategories();
    res.json({ success: true, data: categories });
  });

  // GET /api/v1/songs/categories/:id
  getCategoryById = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const category = await this.songService.getCategoryById(parseInt(id, 10));
    res.json({ success: true, data: category });
  });

  // POST /api/v1/songs/categories
  createCategory = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { name } = req.body;
    const category = await this.songService.createCategory(name, req.user!.id);

    logger.info('Song category created via API', {
      id: category.id,
      name: category.name,
      userId: req.user!.id,
    });

    res.status(201).json({ success: true, data: category });
  });

  // PUT /api/v1/songs/categories/:id
  updateCategory = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { name } = req.body;

    const category = await this.songService.updateCategory(parseInt(id, 10), name, req.user!.id);

    logger.info('Song category updated via API', {
      id: category.id,
      name: category.name,
      userId: req.user!.id,
    });

    res.json({ success: true, data: category });
  });

  // DELETE /api/v1/songs/categories/:id
  deleteCategory = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;

    await this.songService.deleteCategory(parseInt(id, 10), req.user!.id);

    logger.info('Song category deleted via API', {
      id: parseInt(id, 10),
      userId: req.user!.id,
    });

    res.json({ success: true, message: 'Category deleted successfully' });
  });

  // GET /api/v1/songs/:id/export/chordpro
  exportSongToChordPro = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { transpose_key } = req.query;
    const song = await this.songService.getById(parseInt(id, 10));

    if (!song) {
      res.status(404).json({ success: false, error: 'Song not found' });
      return;
    }

    // Get ChordPro source - use stored source or generate from legacy format
    let chordProContent = (song as any).chordpro_source;
    if (!chordProContent) {
      chordProContent = songToChordPro(song as any);
    }

    // Apply transpose if requested by directly modifying ChordPro text
    if (transpose_key && song.original_key && transpose_key !== song.original_key) {
      const { transposeChord, getShift } = require('../utils/chordTranspose');
      const shift = getShift(song.original_key, transpose_key);

      // Replace all [chord] patterns with transposed versions
      chordProContent = chordProContent.replace(/\[([^\]]+)\]/g, (_match: string, chord: string) => {
        const transposedChord = transposeChord(chord, shift, transpose_key);
        return `[${transposedChord}]`;
      });

      // Update the {key: } directive
      chordProContent = chordProContent.replace(
        /\{key:\s*[^\}]+\}/i,
        `{key: ${transpose_key}}`
      );
    }

    const filename = generateChordProFilename(song as any);

    logger.info('Song exported to ChordPro', {
      songId: song.id,
      transposeKey: transpose_key || song.original_key,
      userId: req.user!.id,
    });

    // Set headers for file download
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(chordProContent);
  });

  // POST /api/v1/songs/export/chordpro (bulk export)
  exportSongsToChordPro = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { songIds } = req.body;

    if (!Array.isArray(songIds) || songIds.length === 0) {
      res.status(400).json({
        success: false,
        error: 'songIds array is required',
      });
      return;
    }

    // Fetch all songs
    const songs = await Promise.all(
      songIds.map((id: number) => this.songService.getById(id))
    );

    // Filter out null values (songs not found)
    const validSongs = songs.filter((song) => song !== null);

    if (validSongs.length === 0) {
      res.status(404).json({ success: false, error: 'No songs found' });
      return;
    }

    const chordProContent = songsToChordPro(validSongs as any);
    const filename = `songs_export_${Date.now()}.cho`;

    logger.info('Multiple songs exported to ChordPro', {
      count: validSongs.length,
      userId: req.user!.id,
    });

    // Set headers for file download
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(chordProContent);
  });

  // GET /api/v1/songs/:id/export/pdf
  exportSongToPdf = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { transpose_key, show_chords = 'true', font_size = '100', use_number_notation = 'false', show_bass_notes = 'false', capo_position = '0' } = req.query;

    // Fetch song
    const song = await this.songService.getById(parseInt(id, 10));

    if (!song) {
      res.status(404).json({ success: false, error: 'Song not found' });
      return;
    }

    // Get ChordPro source
    let chordproSource = (song as any).chordpro_source;
    if (!chordproSource) {
      chordproSource = songToChordPro(song as any);
    }

    // Parse ChordPro
    let parsedSong = parseChordPro(chordproSource);

    // Apply transpose if requested
    if (transpose_key && parsedSong.metadata.key && transpose_key !== parsedSong.metadata.key) {
      const { transposeChord, getShift } = require('../utils/chordTranspose');
      const originalKey = parsedSong.metadata.key;
      const shift = getShift(originalKey, transpose_key);

      // Transpose all chords in all sections
      parsedSong.sections = parsedSong.sections.map(section => ({
        ...section,
        lines: section.lines.map(line => ({
          ...line,
          chords: line.chords?.map(chord => ({
            ...chord,
            chord: transposeChord(chord.chord, shift, transpose_key),
          })),
        })),
      }));

      parsedSong.metadata.key = transpose_key as string;
    }

    // Apply bass notes extraction if requested
    if (show_bass_notes === 'true') {
      const { extractBassNote } = require('../utils/chordTranspose');

      parsedSong.sections = parsedSong.sections.map(section => ({
        ...section,
        lines: section.lines.map(line => ({
          ...line,
          chords: line.chords?.map(chord => ({
            ...chord,
            chord: extractBassNote(chord.chord),
          })),
        })),
      }));
    }

    const showChords = show_chords === 'true';
    const filename = generatePdfFilename(song as any);

    logger.info('Song exported to PDF', {
      songId: song.id,
      showChords,
      transposeKey: transpose_key || song.original_key,
      userId: req.user!.id,
    });

    // Generate PDF using Puppeteer with HTML template
    const pdfBuffer = await generateSongPdf(song as any, parsedSong, {
      showChords,
      transposeKey: (transpose_key as string) || song.original_key || undefined,
      fontSize: parseInt(font_size as string, 10),
      useNumberNotation: use_number_notation === 'true',
      showBassNotes: show_bass_notes === 'true',
      capoPosition: parseInt(capo_position as string, 10),
    });

    // Set headers for PDF download
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    // Send the PDF buffer
    res.send(pdfBuffer);
  });

  // === ChordPro Editor API ===

  // GET /api/v1/songs/:id/chordpro
  // Get ChordPro source for editing
  getChordProSource = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const song = await this.songService.getById(parseInt(id, 10));

    if (!song) {
      res.status(404).json({ success: false, error: 'Song not found' });
      return;
    }

    let chordproSource = (song as any).chordpro_source;

    // If no ChordPro source exists, generate it from the legacy JSONB format
    if (!chordproSource) {
      chordproSource = songToChordPro(song as any);
    }

    res.json({
      success: true,
      data: {
        id: song.id,
        chordpro: chordproSource,
        metadata: {
          title: song.title,
          number: song.number,
          author: song.author,
          copyright: song.copyright,
          original_key: song.original_key,
          tempo: song.tempo,
          time_signature: song.time_signature,
          category_id: song.category_id,
          notes: song.notes,
        },
      },
    });
  });

  // PUT /api/v1/songs/:id/chordpro
  // Save ChordPro source and update song
  updateChordProSource = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const { chordpro } = req.body;

    // Capture raw request for error logging (deep clone to prevent tampering)
    const rawRequest = {
      params: { ...req.params },
      body: JSON.parse(JSON.stringify(req.body)), // Deep clone
      userId: req.user?.id,
      timestamp: new Date().toISOString(),
    };

    try {
      if (!chordpro || typeof chordpro !== 'string') {
        res.status(400).json({
          success: false,
          error: 'chordpro string is required',
        });
        return;
      }

      // Validate ChordPro syntax
      const validation = validateChordPro(chordpro);
      if (!validation.valid) {
        res.status(400).json({
          success: false,
          error: 'Invalid ChordPro syntax',
          details: validation.errors,
        });
        return;
      }

      // Parse ChordPro to extract metadata and structure
      const parsed = parseChordPro(chordpro);

      // Update song with ChordPro source
      const updateData: UpdateSongData = {
        title: parsed.metadata.title || undefined,
        number: parsed.metadata.number,
        author: parsed.metadata.artist,
        copyright: parsed.metadata.copyright,
        original_key: parsed.metadata.key,
        tempo: (parsed.metadata.tempo && !isNaN(parsed.metadata.tempo)) ? parsed.metadata.tempo.toString() : undefined,
        time_signature: parsed.metadata.time_signature,
        chordpro_source: chordpro,
      };

      const song = await this.songService.update(
        parseInt(id, 10),
        updateData,
        req.user!.id
      );

      logger.info('Song ChordPro source updated', {
        id: song.id,
        userId: req.user!.id,
      });

      res.json({ success: true, data: song });
    } catch (error: any) {
      // Log raw request on error (truncate chordpro for readability)
      const logData = {
        ...rawRequest,
        body: {
          ...rawRequest.body,
          chordpro: rawRequest.body.chordpro
            ? `[${rawRequest.body.chordpro.length} chars]: ${rawRequest.body.chordpro.substring(0, 200)}...`
            : rawRequest.body.chordpro,
        },
      };
      logger.error('Error updating ChordPro source', error, logData);
      throw error; // Re-throw to let asyncHandler handle it
    }
  });

  // POST /api/v1/songs/chordpro/parse
  // Parse ChordPro live for preview (no save)
  parseChordProLive = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const { chordpro, transpose_key } = _req.body;

    if (!chordpro || typeof chordpro !== 'string') {
      res.status(400).json({
        success: false,
        error: 'chordpro string is required',
      });
      return;
    }

    try {
      let parsedSong = parseChordPro(chordpro);
      const validation = validateChordPro(chordpro);

      // Apply transpose if requested
      if (transpose_key && parsedSong.metadata.key && transpose_key !== parsedSong.metadata.key) {
        const originalKey = parsedSong.metadata.key;
        const { transposeChord, getShift } = require('../utils/chordTranspose');

        // Calculate shift
        const shift = getShift(originalKey, transpose_key);

        // Transpose all chords in all sections
        parsedSong.sections = parsedSong.sections.map(section => ({
          ...section,
          lines: section.lines.map(line => ({
            ...line,
            chords: line.chords ? line.chords.map(chord => ({
              ...chord,
              chord: transposeChord(chord.chord, shift, transpose_key),
            })) : [],
          })),
        }));

        // Update metadata key
        parsedSong.metadata.key = transpose_key;
      }

      res.json({
        success: true,
        data: {
          parsed: parsedSong,
          errors: validation.errors,
          warnings: validation.warnings,
        },
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: 'Failed to parse ChordPro',
        details: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  });

  // POST /api/v1/songs/chordpro/validate
  // Validate ChordPro syntax in real-time
  validateChordProSyntax = asyncHandler(async (_req: AuthenticatedRequest, res: Response) => {
    const { chordpro } = _req.body;

    if (!chordpro || typeof chordpro !== 'string') {
      res.status(400).json({
        success: false,
        error: 'chordpro string is required',
      });
      return;
    }

    const validation = validateChordPro(chordpro);

    res.json({
      success: true,
      data: validation,
    });
  });

  // === OpenSong XML Import/Export ===

  exportSongToOpenSong = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const song = await this.songService.getById(parseInt(id, 10));

    if (!song) {
      res.status(404).json({ success: false, error: 'Song not found' });
      return;
    }

    // Use export service to convert to OpenSong XML
    const openSongXml = this.exportImportService.exportToOpenSong(song);

    // Generate filename
    const filename = this.exportImportService.generateFilename(song.title, 'xml');

    res.setHeader('Content-Type', 'application/xml');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(openSongXml);
  });

  importSongFromOpenSong = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { opensong_xml, category_id } = req.body;

    if (!opensong_xml || typeof opensong_xml !== 'string') {
      res.status(400).json({
        success: false,
        error: 'opensong_xml string is required',
      });
      return;
    }

    try {
      // Use import service to convert and extract data
      const songData = this.exportImportService.importFromOpenSong(opensong_xml);

      // Add category_id if provided
      const finalSongData: any = {
        ...songData,
        category_id: category_id ? parseInt(category_id, 10) : null,
      };

      // Create song in database
      const newSong = await this.songService.create(finalSongData, req.user!.id, 'import');

      res.status(201).json({
        success: true,
        data: newSong,
      });
    } catch (error: any) {
      res.status(400).json({
        success: false,
        error: `Failed to import OpenSong XML: ${error.message}`,
      });
    }
  });
}
