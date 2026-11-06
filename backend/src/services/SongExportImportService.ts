/**
 * Song Export/Import Service
 * Handles exporting songs to various formats (ChordPro, PDF, OpenSong XML)
 * and importing songs from various formats (OpenSong XML)
 *
 * Following Single Responsibility Principle - this service is responsible ONLY for
 * export/import operations, not for song CRUD operations
 */

import { Song } from '../repositories/SongRepository';
import { songToChordPro } from '../utils/chordProExport';
import { parseChordPro } from '../utils/chordProParser';
import { openSongToChordPro, chordProToOpenSong } from '../utils/openSongConverter';

export interface ImportResult {
  title: string;
  author: string | null;
  copyright: string | null;
  original_key: string | null;
  tempo: string | null | number;
  time_signature: string | null;
  chordpro_source: string;
}

/**
 * Service for handling song OpenSong XML export and import operations
 */
export class SongExportImportService {
  /**
   * Export song to ChordPro format
   */
  exportToChordPro(song: Song): string {
    // Check if we have stored ChordPro source
    const chordProSource = (song as any).chordpro_source;

    if (chordProSource) {
      return chordProSource;
    }

    // Generate ChordPro from song data
    return songToChordPro(song as any);
  }

  /**
   * Export song to OpenSong XML format
   */
  exportToOpenSong(song: Song): string {
    // Get ChordPro source
    let chordProContent = (song as any).chordpro_source;
    if (!chordProContent) {
      chordProContent = songToChordPro(song as any);
    }

    // Convert ChordPro to OpenSong XML
    const openSongXml = chordProToOpenSong(chordProContent);

    return openSongXml;
  }

  /**
   * Import song from OpenSong XML format
   * Returns song data ready to be created in database
   */
  importFromOpenSong(openSongXml: string): ImportResult {
    // Convert OpenSong XML to ChordPro
    const chordProContent = openSongToChordPro(openSongXml);

    // Parse ChordPro to extract metadata
    const parsedSong = parseChordPro(chordProContent);

    // Prepare song data
    const songData: ImportResult = {
      title: parsedSong.metadata.title || 'Untitled',
      author: parsedSong.metadata.artist || null,
      copyright: parsedSong.metadata.copyright || null,
      original_key: parsedSong.metadata.key || null,
      tempo: parsedSong.metadata.tempo || null,
      time_signature: parsedSong.metadata.time_signature || null,
      chordpro_source: chordProContent,
    };

    return songData;
  }

  /**
   * Generate a safe filename for export
   */
  generateFilename(title: string, extension: string): string {
    const safeName = title
      .replace(/[^a-zA-Z0-9\s-]/g, '')
      .replace(/\s+/g, '_')
      .toLowerCase();

    return `${safeName}.${extension}`;
  }
}
