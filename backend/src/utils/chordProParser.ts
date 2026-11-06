/**
 * ChordPro Parser
 * Parses ChordPro format strings into internal song structure
 * ChordPro specification: https://www.chordpro.org/
 */

export interface ChordAnnotation {
  position: number;
  chord: string;
}

export interface LyricsLine {
  text: string;
  chords?: ChordAnnotation[];
  section?: string;
}

export interface ParsedSong {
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
  sections: Array<{
    type: 'verse' | 'chorus' | 'bridge' | 'instrumental' | 'intro' | 'outro' | 'tab';
    label?: string;
    lines: Array<{
      text: string;
      chords: Array<{ position: number; chord: string }>;
    }>;
  }>;
}

export interface ValidationResult {
  valid: boolean;
  errors: Array<{
    line: number;
    message: string;
  }>;
  warnings: Array<{
    line: number;
    message: string;
  }>;
}

/**
 * Parse ChordPro string into internal song structure
 */
export function parseChordPro(input: string): ParsedSong {
  const lines = input.split('\n');
  const metadata: ParsedSong['metadata'] = {};
  const sections: ParsedSong['sections'] = [];
  let currentSection: ParsedSong['sections'][0] | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    if (!line) {
      // Empty line - skip
      continue;
    }

    // Check for metadata directives
    if (line.startsWith('{') && line.endsWith('}')) {
      const directive = line.slice(1, -1);
      const colonIndex = directive.indexOf(':');

      if (colonIndex !== -1) {
        const key = directive.slice(0, colonIndex).trim().toLowerCase();
        const value = directive.slice(colonIndex + 1).trim();

        // Handle metadata directives
        switch (key) {
          case 'title':
          case 't':
            metadata.title = value;
            break;
          case 'artist':
          case 'a':
            metadata.artist = value;
            break;
          case 'key':
            metadata.key = value;
            break;
          case 'tempo':
            metadata.tempo = parseInt(value, 10);
            break;
          case 'time':
            metadata.time_signature = value;
            break;
          case 'copyright':
            metadata.copyright = value;
            break;
          case 'number':
            metadata.number = value;
            break;
          case 'comment':
          case 'c':
            // Try to extract category from comment
            if (value.toLowerCase().startsWith('categorie')) {
              metadata.category = value.replace(/^categorie\s*-\s*/i, '').trim();
            }
            break;
          case 'start_of_verse':
          case 'sov':
            currentSection = {
              type: 'verse',
              label: value || undefined,
              lines: [],
            };
            sections.push(currentSection);
            break;
          case 'start_of_chorus':
          case 'soc':
            currentSection = {
              type: 'chorus',
              label: value || undefined,
              lines: [],
            };
            sections.push(currentSection);
            break;
          case 'start_of_bridge':
          case 'sob':
            currentSection = {
              type: 'bridge',
              label: value || undefined,
              lines: [],
            };
            sections.push(currentSection);
            break;
          case 'start_of_tab':
          case 'sot':
            currentSection = {
              type: 'tab',
              label: value || undefined,
              lines: [],
            };
            sections.push(currentSection);
            break;
          case 'start_of_intro':
            currentSection = {
              type: 'intro',
              label: value || undefined,
              lines: [],
            };
            sections.push(currentSection);
            break;
          case 'start_of_outro':
            currentSection = {
              type: 'outro',
              label: value || undefined,
              lines: [],
            };
            sections.push(currentSection);
            break;
          case 'start_of_instrumental':
            currentSection = {
              type: 'instrumental',
              label: value || undefined,
              lines: [],
            };
            sections.push(currentSection);
            break;
          case 'end_of_verse':
          case 'eov':
          case 'end_of_chorus':
          case 'eoc':
          case 'end_of_bridge':
          case 'eob':
          case 'end_of_tab':
          case 'eot':
          case 'end_of_intro':
          case 'end_of_outro':
          case 'end_of_instrumental':
            // End of section - no action needed
            currentSection = null;
            break;
        }
      } else {
        // Handle directives without colons
        const key = directive.toLowerCase();
        switch (key) {
          case 'start_of_verse':
          case 'sov':
            currentSection = {
              type: 'verse',
              lines: [],
            };
            sections.push(currentSection);
            break;
          case 'start_of_chorus':
          case 'soc':
            currentSection = {
              type: 'chorus',
              lines: [],
            };
            sections.push(currentSection);
            break;
          case 'start_of_bridge':
          case 'sob':
            currentSection = {
              type: 'bridge',
              lines: [],
            };
            sections.push(currentSection);
            break;
          case 'start_of_intro':
            currentSection = {
              type: 'intro',
              lines: [],
            };
            sections.push(currentSection);
            break;
          case 'start_of_outro':
            currentSection = {
              type: 'outro',
              lines: [],
            };
            sections.push(currentSection);
            break;
          case 'start_of_instrumental':
            currentSection = {
              type: 'instrumental',
              lines: [],
            };
            sections.push(currentSection);
            break;
          case 'end_of_verse':
          case 'eov':
          case 'end_of_chorus':
          case 'eoc':
          case 'end_of_bridge':
          case 'eob':
          case 'end_of_intro':
          case 'end_of_outro':
          case 'end_of_instrumental':
            currentSection = null;
            break;
        }
      }
    } else {
      // Regular lyrics line with possible chords
      const parsedLine = parseChordProLine(line);

      // If no section exists, create a default verse section
      if (!currentSection) {
        currentSection = {
          type: 'verse',
          lines: [],
        };
        sections.push(currentSection);
      }

      currentSection.lines.push(parsedLine);
    }
  }

  return {
    metadata,
    sections,
  };
}

/**
 * Parse a single ChordPro line with inline chords
 * Example: "[A]Hello [D]world" -> { text: "Hello world", chords: [{position: 0, chord: "A"}, {position: 6, chord: "D"}] }
 */
function parseChordProLine(line: string): { text: string; chords: ChordAnnotation[] } {
  const chords: ChordAnnotation[] = [];
  let text = '';
  let position = 0;
  let i = 0;

  while (i < line.length) {
    if (line[i] === '[') {
      // Found start of chord
      const endIndex = line.indexOf(']', i);
      if (endIndex !== -1) {
        const chord = line.slice(i + 1, endIndex);
        chords.push({
          position,
          chord,
        });
        i = endIndex + 1;
      } else {
        // No closing bracket, treat as regular text
        text += line[i];
        position++;
        i++;
      }
    } else {
      text += line[i];
      position++;
      i++;
    }
  }

  return { text, chords };
}

/**
 * Validate ChordPro syntax
 */
export function validateChordPro(input: string): ValidationResult {
  const errors: ValidationResult['errors'] = [];
  const warnings: ValidationResult['warnings'] = [];
  const lines = input.split('\n');
  const sectionStack: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const lineNum = i + 1;

    if (!line) continue;

    // Check for directives
    if (line.startsWith('{')) {
      if (!line.endsWith('}')) {
        errors.push({
          line: lineNum,
          message: 'Directive not properly closed - missing }',
        });
      }

      const directive = line.slice(1, -1);
      const colonIndex = directive.indexOf(':');
      const key = colonIndex !== -1
        ? directive.slice(0, colonIndex).trim().toLowerCase()
        : directive.toLowerCase();

      // Check for start_of_ directives
      if (key.startsWith('start_of_') || ['sov', 'soc', 'sob', 'sot'].includes(key)) {
        sectionStack.push(key);
      }

      // Check for end_of_ directives
      if (key.startsWith('end_of_') || ['eov', 'eoc', 'eob', 'eot'].includes(key)) {
        if (sectionStack.length === 0) {
          warnings.push({
            line: lineNum,
            message: `End directive ${key} without matching start directive`,
          });
        } else {
          sectionStack.pop();
        }
      }
    }

    // Check for unclosed chord brackets
    const openBrackets = (line.match(/\[/g) || []).length;
    const closeBrackets = (line.match(/\]/g) || []).length;
    if (openBrackets !== closeBrackets) {
      errors.push({
        line: lineNum,
        message: 'Mismatched chord brackets [ ]',
      });
    }
  }

  // Check for unclosed sections
  if (sectionStack.length > 0) {
    warnings.push({
      line: lines.length,
      message: `${sectionStack.length} section(s) not closed`,
    });
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Convert internal song structure back to ChordPro format
 * This is a convenience wrapper around the existing songToChordPro function
 */
export function serializeToChordPro(song: ParsedSong): string {
  const lines: string[] = [];

  // Add metadata directives
  if (song.metadata.title) {
    lines.push(`{title: ${song.metadata.title}}`);
  }

  if (song.metadata.number) {
    lines.push(`{number: ${song.metadata.number}}`);
  }

  if (song.metadata.artist) {
    lines.push(`{artist: ${song.metadata.artist}}`);
  }

  if (song.metadata.copyright) {
    lines.push(`{copyright: ${song.metadata.copyright}}`);
  }

  if (song.metadata.key) {
    lines.push(`{key: ${song.metadata.key}}`);
  }

  if (song.metadata.tempo) {
    lines.push(`{tempo: ${song.metadata.tempo}}`);
  }

  if (song.metadata.time_signature) {
    lines.push(`{time: ${song.metadata.time_signature}}`);
  }

  if (song.metadata.category) {
    lines.push(`{comment: Categorie - ${song.metadata.category}}`);
  }

  // Add blank line after metadata
  if (Object.keys(song.metadata).length > 0) {
    lines.push('');
  }

  // Process sections
  song.sections.forEach((section, sectionIndex) => {
    // Add section start directive
    const sectionLabel = section.label ? `: ${section.label}` : '';
    lines.push(`{start_of_${section.type}${sectionLabel}}`);

    // Add lines
    section.lines.forEach((line) => {
      const chordProLine = lineToChordProString(line);
      lines.push(chordProLine);
    });

    // Add section end directive
    lines.push(`{end_of_${section.type}}`);

    // Add blank line between sections (except after last section)
    if (sectionIndex < song.sections.length - 1) {
      lines.push('');
    }
  });

  return lines.join('\n');
}

/**
 * Convert a line with chords back to ChordPro format
 */
function lineToChordProString(line: { text: string; chords: ChordAnnotation[] }): string {
  if (!line.chords || line.chords.length === 0) {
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
 * Convert ParsedSong to the legacy JSON format for backward compatibility
 */
export function parsedSongToLegacyFormat(song: ParsedSong): {
  lines: LyricsLine[];
} {
  const lines: LyricsLine[] = [];

  song.sections.forEach((section) => {
    section.lines.forEach((line) => {
      lines.push({
        text: line.text,
        chords: line.chords,
        section: section.type,
      });
    });
  });

  return { lines };
}
