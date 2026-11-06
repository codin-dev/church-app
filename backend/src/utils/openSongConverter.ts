/**
 * OpenSong XML ↔ ChordPro Converter
 * Handles bidirectional conversion between OpenSong XML format and ChordPro format
 */

import { XMLParser, XMLBuilder } from 'fast-xml-parser';

interface ChordPosition {
  position: number;
  chord: string;
}

/**
 * Convert OpenSong XML to ChordPro format
 */
export function openSongToChordPro(xmlContent: string): string {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    textNodeName: '#text',
    parseTagValue: false,
    trimValues: true,
  });

  const parsed = parser.parse(xmlContent);
  const song = parsed.song;

  if (!song) {
    throw new Error('Invalid OpenSong XML: missing <song> root element');
  }

  const chordProLines: string[] = [];

  // Add metadata
  if (song.title) {
    chordProLines.push(`{title: ${song.title}}`);
  }

  if (song.key) {
    chordProLines.push(`{key: ${song.key}}`);
  }

  if (song.author) {
    chordProLines.push(`{artist: ${song.author}}`);
  }

  if (song.copyright) {
    chordProLines.push(`{copyright: ${song.copyright}}`);
  }

  if (song.tempo) {
    chordProLines.push(`{tempo: ${song.tempo}}`);
  }

  if (song.time_sig) {
    chordProLines.push(`{time: ${song.time_sig}}`);
  }

  if (song.ccli) {
    chordProLines.push(`{comment: CCLI ${song.ccli}}`);
  }

  // Add blank line after metadata
  if (chordProLines.length > 0) {
    chordProLines.push('');
  }

  // Process lyrics
  if (song.lyrics) {
    const lyricsLines = song.lyrics.split('\n');
    let i = 0;
    let currentSection: string | null = null;

    while (i < lyricsLines.length) {
      const line = lyricsLines[i];

      // Check for section markers
      const sectionMatch = line.match(/^\[([A-Z])(\d*)\]$/);
      if (sectionMatch) {
        const [, sectionType, sectionNum] = sectionMatch;

        // Close previous section if any
        if (currentSection) {
          chordProLines.push(`{end_of_${currentSection}}`);
          chordProLines.push('');
        }

        // Map OpenSong section types to ChordPro
        let chordProSection: string;
        let label = '';

        switch (sectionType) {
          case 'V':
            chordProSection = 'verse';
            if (sectionNum) label = `: Strofă ${sectionNum}`;
            break;
          case 'C':
            chordProSection = 'chorus';
            if (sectionNum) label = `: Refren ${sectionNum}`;
            break;
          case 'B':
            chordProSection = 'bridge';
            if (sectionNum) label = `: Punte ${sectionNum}`;
            break;
          case 'P':
            // Pre-chorus - treat as verse with special label
            chordProSection = 'verse';
            label = ': Pre-refren';
            break;
          default:
            chordProSection = 'verse';
            label = sectionNum ? `: Secțiune ${sectionType}${sectionNum}` : '';
        }

        chordProLines.push(`{start_of_${chordProSection}${label}}`);
        currentSection = chordProSection;
        i++;
        continue;
      }

      // Check for chord line (starts with .)
      if (line.startsWith('.')) {
        const chordLine = line.substring(1); // Remove the '.' prefix
        const nextLine = i + 1 < lyricsLines.length ? lyricsLines[i + 1] : '';

        // Parse chords and their positions
        const chords = parseOpenSongChordLine(chordLine);

        // If we have a lyrics line following, merge chords into it
        if (nextLine && !nextLine.startsWith('[') && !nextLine.startsWith('.')) {
          const mergedLine = mergeChordsWithLyricsLine(chords, nextLine);
          chordProLines.push(mergedLine);
          i += 2; // Skip both chord line and lyrics line
        } else {
          // Chord line without lyrics (instrumental or spacing)
          // Just add the chords as is
          const instrumentalLine = chords.map(c => `[${c.chord}]`).join(' ');
          chordProLines.push(instrumentalLine);
          i++;
        }
      } else if (line.trim() === '') {
        // Empty line
        chordProLines.push('');
        i++;
      } else if (!line.startsWith('[')) {
        // Regular lyrics line without chords
        // Keep it as is (might be text like "Ref:", "2.", etc)
        chordProLines.push(line.trim());
        i++;
      } else {
        i++;
      }
    }

    // Close last section if any
    if (currentSection) {
      chordProLines.push(`{end_of_${currentSection}}`);
    }
  }

  return chordProLines.join('\n');
}

/**
 * Parse OpenSong chord line to extract chords and their positions
 */
function parseOpenSongChordLine(chordLine: string): ChordPosition[] {
  const chords: ChordPosition[] = [];
  const tokens = chordLine.split(/\s+/);
  let position = 0;

  for (const token of tokens) {
    if (token.trim()) {
      // Find the position of this chord in the original line
      const chordPos = chordLine.indexOf(token, position);
      chords.push({
        position: chordPos,
        chord: token.trim(),
      });
      position = chordPos + token.length;
    }
  }

  return chords;
}

/**
 * Merge chords with lyrics line based on position alignment
 */
function mergeChordsWithLyricsLine(chords: ChordPosition[], lyricsLine: string): string {
  // Trim leading spaces from lyrics but keep track of offset
  const trimmedLyrics = lyricsLine.trimStart();
  const leadingSpaces = lyricsLine.length - trimmedLyrics.length;

  // Adjust chord positions based on leading spaces
  const adjustedChords = chords.map(c => ({
    position: Math.max(0, c.position - leadingSpaces),
    chord: c.chord,
  }));

  // Build result by inserting chords at their positions
  let result = '';
  let lastPos = 0;

  // Sort chords by position
  const sortedChords = adjustedChords.sort((a, b) => a.position - b.position);

  for (const chordPos of sortedChords) {
    // Add lyrics text before this chord
    if (chordPos.position >= lastPos && chordPos.position <= trimmedLyrics.length) {
      result += trimmedLyrics.substring(lastPos, chordPos.position);
      result += `[${chordPos.chord}]`;
      lastPos = chordPos.position;
    }
  }

  // Add remaining lyrics
  result += trimmedLyrics.substring(lastPos);

  return result;
}

/**
 * Convert ChordPro to OpenSong XML format
 */
export function chordProToOpenSong(chordProContent: string): string {
  const lines = chordProContent.split('\n');

  const metadata: any = {
    title: '',
    key: '',
    author: '',
    copyright: '',
    tempo: '',
    time_sig: '',
    ccli: '',
  };

  const lyricsLines: string[] = [];
  let inSection = false;
  let sectionCount: { [key: string]: number } = { V: 0, C: 0, B: 0 };

  for (const line of lines) {
    const trimmed = line.trim();

    // Parse metadata directives
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      const directive = trimmed.slice(1, -1);
      const colonIndex = directive.indexOf(':');

      if (colonIndex !== -1) {
        const key = directive.slice(0, colonIndex).trim().toLowerCase();
        const value = directive.slice(colonIndex + 1).trim();

        switch (key) {
          case 'title':
          case 't':
            metadata.title = value;
            break;
          case 'artist':
          case 'a':
            metadata.author = value;
            break;
          case 'key':
            metadata.key = value;
            break;
          case 'tempo':
            metadata.tempo = value;
            break;
          case 'time':
            metadata.time_sig = value;
            break;
          case 'copyright':
            metadata.copyright = value;
            break;
          case 'comment':
          case 'c':
            if (value.startsWith('CCLI')) {
              metadata.ccli = value.replace(/^CCLI\s*/i, '').trim();
            }
            break;
          case 'start_of_verse':
          case 'sov':
            sectionCount.V++;
            lyricsLines.push(`[V${sectionCount.V}]`);
            inSection = true;
            break;
          case 'start_of_chorus':
          case 'soc':
            sectionCount.C++;
            lyricsLines.push(`[C${sectionCount.C}]`);
            inSection = true;
            break;
          case 'start_of_bridge':
          case 'sob':
            sectionCount.B++;
            lyricsLines.push(`[B${sectionCount.B}]`);
            inSection = true;
            break;
          case 'end_of_verse':
          case 'eov':
          case 'end_of_chorus':
          case 'eoc':
          case 'end_of_bridge':
          case 'eob':
            inSection = false;
            lyricsLines.push(''); // Add blank line between sections
            break;
        }
      } else {
        // Handle directives without colons
        const key = directive.toLowerCase();
        if (key === 'start_of_verse' || key === 'sov') {
          sectionCount.V++;
          lyricsLines.push(`[V${sectionCount.V}]`);
          inSection = true;
        } else if (key === 'start_of_chorus' || key === 'soc') {
          sectionCount.C++;
          lyricsLines.push(`[C${sectionCount.C}]`);
          inSection = true;
        } else if (key === 'start_of_bridge' || key === 'sob') {
          sectionCount.B++;
          lyricsLines.push(`[B${sectionCount.B}]`);
          inSection = true;
        }
      }
    } else if (inSection && trimmed) {
      // Process lyrics line with inline chords
      const { chordLine, lyricsLine } = extractChordsFromChordProLine(trimmed);

      if (chordLine) {
        lyricsLines.push(`.${chordLine}`);
      }
      lyricsLines.push(` ${lyricsLine}`);
    } else if (trimmed === '') {
      if (inSection) {
        lyricsLines.push('');
      }
    }
  }

  // Build XML
  const songData: any = {
    title: metadata.title || 'Untitled',
    lyrics: lyricsLines.join('\n'),
  };

  if (metadata.key) songData.key = metadata.key;
  if (metadata.author) songData.author = metadata.author;
  if (metadata.copyright) songData.copyright = metadata.copyright;
  if (metadata.tempo) songData.tempo = metadata.tempo;
  if (metadata.time_sig) songData.time_sig = metadata.time_sig;
  if (metadata.ccli) songData.ccli = metadata.ccli;

  const builder = new XMLBuilder({
    ignoreAttributes: false,
    format: false,
    suppressEmptyNode: true,
  });

  const xmlObj = {
    '?xml': {
      '@_version': '1.0',
      '@_encoding': 'UTF-8',
    },
    song: songData,
  };

  return builder.build(xmlObj);
}

/**
 * Extract chords from ChordPro line and create separate chord/lyrics lines for OpenSong
 */
function extractChordsFromChordProLine(line: string): { chordLine: string; lyricsLine: string } {
  const chords: Array<{ position: number; chord: string }> = [];
  let lyricsText = '';
  let position = 0;

  // Parse inline chords [chord]
  let i = 0;
  while (i < line.length) {
    if (line[i] === '[') {
      const endIndex = line.indexOf(']', i);
      if (endIndex !== -1) {
        const chord = line.slice(i + 1, endIndex);
        chords.push({ position, chord });
        i = endIndex + 1;
      } else {
        lyricsText += line[i];
        position++;
        i++;
      }
    } else {
      lyricsText += line[i];
      position++;
      i++;
    }
  }

  // Build chord line with proper spacing
  let chordLine = '';
  if (chords.length > 0) {
    for (const { position: pos, chord } of chords) {
      // Add spaces to align chord at the correct position
      while (chordLine.length < pos) {
        chordLine += ' ';
      }
      chordLine += chord;
      chordLine += ' '; // Add space after chord
    }
  }

  return {
    chordLine: chordLine.trim() ? chordLine : '',
    lyricsLine: lyricsText,
  };
}
