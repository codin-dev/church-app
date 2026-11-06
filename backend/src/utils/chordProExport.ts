/**
 * ChordPro Export Utility
 * Converts song data (stored in JSONB format) to ChordPro format
 * ChordPro specification: https://www.chordpro.org/
 */

interface ChordAnnotation {
  position: number;
  chord: string;
}

interface LyricsLine {
  text: string;
  chords?: ChordAnnotation[];
  section?: string; // e.g., "verse", "chorus", "bridge"
}

interface SongData {
  title: string;
  number?: string;
  author?: string;
  copyright?: string;
  original_key?: string;
  tempo?: string;
  time_signature?: string;
  category?: string;
  lyrics: {
    lines: LyricsLine[];
  };
  notes?: string;
}

/**
 * Convert song data to ChordPro format
 */
export function songToChordPro(song: SongData): string {
  const lines: string[] = [];

  // Add metadata directives
  lines.push(`{title: ${song.title}}`);

  if (song.number) {
    lines.push(`{number: ${song.number}}`);
  }

  if (song.author) {
    lines.push(`{artist: ${song.author}}`);
  }

  if (song.copyright) {
    lines.push(`{copyright: ${song.copyright}}`);
  }

  if (song.original_key) {
    lines.push(`{key: ${song.original_key}}`);
  }

  if (song.tempo) {
    lines.push(`{tempo: ${song.tempo}}`);
  }

  if (song.time_signature) {
    lines.push(`{time: ${song.time_signature}}`);
  }

  if (song.category) {
    lines.push(`{comment: Categorie - ${song.category}}`);
  }

  // Add blank line after metadata
  lines.push('');

  // Process lyrics with chords
  let currentSection: string | null = null;
  let sectionCounter: { [key: string]: number } = {};

  song.lyrics.lines.forEach((line, index) => {
    // Handle section changes
    if (line.section && line.section !== currentSection) {
      // Close previous section if needed
      if (currentSection) {
        lines.push(`{end_of_${currentSection}}`);
        lines.push('');
      }

      // Start new section
      currentSection = line.section;

      // Increment section counter
      if (!sectionCounter[currentSection]) {
        sectionCounter[currentSection] = 0;
      }
      sectionCounter[currentSection]++;

      // Add section label
      const sectionLabel = getSectionLabel(currentSection, sectionCounter[currentSection]);
      lines.push(`{start_of_${currentSection}${sectionLabel}}`);
    }

    // Convert line with chords to ChordPro format
    const chordProLine = lineToChordPro(line);
    lines.push(chordProLine);

    // Close section at the end if needed
    if (index === song.lyrics.lines.length - 1 && currentSection) {
      lines.push(`{end_of_${currentSection}}`);
    }
  });

  // Add notes as comment if present
  if (song.notes) {
    lines.push('');
    lines.push(`{comment: ${song.notes}}`);
  }

  return lines.join('\n');
}

/**
 * Get section label for ChordPro directive
 */
function getSectionLabel(section: string, count: number): string {
  const labels: { [key: string]: string } = {
    verse: 'Strofă',
    chorus: 'Refren',
    bridge: 'Punte',
    intro: 'Intro',
    outro: 'Coda',
    instrumental: 'Instrumental',
  };

  const label = labels[section] || section.charAt(0).toUpperCase() + section.slice(1);

  // Only add number if count > 1 or if it's a verse (verses are always numbered)
  if (section === 'verse' || count > 1) {
    return `: ${label} ${count}`;
  }

  return '';
}

/**
 * Convert a single lyrics line with chord annotations to ChordPro format
 */
function lineToChordPro(line: LyricsLine): string {
  if (!line.chords || line.chords.length === 0) {
    // Line without chords
    return line.text;
  }

  // Sort chords by position
  const sortedChords = [...line.chords].sort((a, b) => a.position - b.position);

  let result = '';
  let lastPosition = 0;

  sortedChords.forEach((chordAnnotation) => {
    // Add text before the chord
    result += line.text.substring(lastPosition, chordAnnotation.position);

    // Add chord in brackets
    result += `[${chordAnnotation.chord}]`;

    lastPosition = chordAnnotation.position;
  });

  // Add remaining text after last chord
  result += line.text.substring(lastPosition);

  return result;
}

/**
 * Export multiple songs to ChordPro format (concatenated)
 */
export function songsToChordPro(songs: SongData[]): string {
  return songs
    .map((song) => songToChordPro(song))
    .join('\n\n---\n\n'); // Separate songs with a horizontal rule
}

/**
 * Generate filename for ChordPro export
 */
export function generateChordProFilename(song: SongData): string {
  // Sanitize title for filename
  const sanitized = song.title
    .replace(/[^a-zA-Z0-9\s-]/g, '') // Remove special characters
    .replace(/\s+/g, '_') // Replace spaces with underscores
    .toLowerCase();

  return `${sanitized}.cho`;
}

/**
 * Convert ParsedSong back to ChordPro format (for transpose export)
 */
interface ParsedChordAnnotation {
  position: number;
  chord: string;
}

interface ParsedLyricsLine {
  text: string;
  chords?: ParsedChordAnnotation[];
}

interface ParsedSection {
  type: 'verse' | 'chorus' | 'bridge' | 'instrumental' | 'intro' | 'outro' | 'tab';
  label?: string;
  lines: ParsedLyricsLine[];
}

interface ParsedSong {
  metadata: {
    title?: string;
    artist?: string;
    key?: string;
    tempo?: number;
    time_signature?: string;
    copyright?: string;
    category?: string;
    number?: string;
  };
  sections: ParsedSection[];
}

export function generateChordProFromParsed(parsedSong: ParsedSong): string {
  const lines: string[] = [];

  // Add metadata directives
  if (parsedSong.metadata.title) {
    lines.push(`{title: ${parsedSong.metadata.title}}`);
  }

  if (parsedSong.metadata.number) {
    lines.push(`{number: ${parsedSong.metadata.number}}`);
  }

  if (parsedSong.metadata.artist) {
    lines.push(`{artist: ${parsedSong.metadata.artist}}`);
  }

  if (parsedSong.metadata.copyright) {
    lines.push(`{copyright: ${parsedSong.metadata.copyright}}`);
  }

  if (parsedSong.metadata.key) {
    lines.push(`{key: ${parsedSong.metadata.key}}`);
  }

  if (parsedSong.metadata.tempo) {
    lines.push(`{tempo: ${parsedSong.metadata.tempo}}`);
  }

  if (parsedSong.metadata.time_signature) {
    lines.push(`{time: ${parsedSong.metadata.time_signature}}`);
  }

  if (parsedSong.metadata.category) {
    lines.push(`{comment: Categorie - ${parsedSong.metadata.category}}`);
  }

  // Add blank line after metadata
  lines.push('');

  // Process sections
  let verseCount = 0;
  parsedSong.sections.forEach((section, sectionIndex) => {
    const sectionType = section.type;

    // Increment verse counter
    if (sectionType === 'verse') {
      verseCount++;
    }

    // Generate section label
    let sectionLabel = '';
    if (section.label) {
      sectionLabel = `: ${section.label}`;
    } else if (sectionType === 'verse') {
      sectionLabel = `: Strofa ${verseCount}`;
    }

    // Start section directive
    lines.push(`{start_of_${sectionType}${sectionLabel}}`);

    // Add lines with chords
    section.lines.forEach((line) => {
      const chordProLine = parsedLineToChordPro(line);
      lines.push(chordProLine);
    });

    // End section directive
    lines.push(`{end_of_${sectionType}}`);

    // Add blank line between sections
    if (sectionIndex < parsedSong.sections.length - 1) {
      lines.push('');
    }
  });

  return lines.join('\n');
}

/**
 * Convert a ParsedLyricsLine to ChordPro format
 */
function parsedLineToChordPro(line: ParsedLyricsLine): string {
  if (!line.chords || line.chords.length === 0) {
    return line.text;
  }

  const sortedChords = [...line.chords].sort((a, b) => a.position - b.position);

  let result = '';
  let lastPosition = 0;

  sortedChords.forEach((chordAnnotation) => {
    result += line.text.substring(lastPosition, chordAnnotation.position);
    result += `[${chordAnnotation.chord}]`;
    lastPosition = chordAnnotation.position;
  });

  result += line.text.substring(lastPosition);

  return result;
}
