/**
 * Chord Transposition Utility
 * Transposes chords between different musical keys
 * Supports sharps (#), flats (b), and preserves chord quality (m, 7, sus4, etc.)
 */

const NOTES_SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTES_FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

// Keys that prefer flats notation
const FLAT_KEYS = ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb', 'Fm', 'Bbm', 'Ebm', 'Abm', 'Dbm', 'Gbm', 'Cbm'];

interface ChordParts {
  root: string;
  quality: string;
  bass: string | null;
}

/**
 * Get the index (0-11) of a note
 */
function noteToIndex(note: string): number {
  const base = note.replace(/[^A-G#b]/g, ''); // Extract just the note
  const idxSharp = NOTES_SHARPS.indexOf(base);
  if (idxSharp !== -1) return idxSharp;
  const idxFlat = NOTES_FLATS.indexOf(base);
  if (idxFlat !== -1) return idxFlat;
  throw new Error(`Unknown note: ${note}`);
}

/**
 * Convert index (0-11) to note suitable for target key
 */
function indexToNote(index: number, targetKey: string): string {
  const preferFlats = FLAT_KEYS.includes(targetKey);
  const notes = preferFlats ? NOTES_FLATS : NOTES_SHARPS;
  return notes[index % 12];
}

/**
 * Parse chord into components (root, quality, optional bass)
 * Case-sensitive: uppercase = major (e.g., "A" = La Major), lowercase = minor (e.g., "a" = La Minor)
 * Examples:
 *   "C" -> { root: "C", quality: "", bass: null }
 *   "a" -> { root: "A", quality: "m", bass: null } (lowercase = minor)
 *   "Am" -> { root: "A", quality: "m", bass: null }
 *   "G7" -> { root: "G", quality: "7", bass: null }
 *   "C/G" -> { root: "C", quality: "", bass: "G" }
 *   "F/a" -> { root: "F", quality: "", bass: "A" with quality "m" } (F major with La minor bass)
 *   "Am7/E" -> { root: "A", quality: "m7", bass: "E" }
 */
function parseChord(chord: string): ChordParts {
  // First, check if the root note is lowercase (indicating minor)
  const rootIsLowercase = /^[a-g]/.test(chord);

  // Parse slash chord notation: note/bassNote
  const slashParts = chord.split('/');
  const mainChordPart = slashParts[0];
  const bassPart = slashParts[1] || null;

  // Parse main chord (root + quality)
  const mainMatch = mainChordPart.match(/^([a-gA-G](?:#|b)?)(.*)$/);
  if (!mainMatch) throw new Error(`Invalid chord: ${chord}`);

  let root = mainMatch[1].charAt(0).toUpperCase() + mainMatch[1].slice(1); // Normalize root to uppercase
  let quality = mainMatch[2] || '';

  // If root was lowercase and there's no explicit 'm' in quality, add 'm' for minor
  if (rootIsLowercase && !quality.startsWith('m')) {
    quality = 'm' + quality;
  }

  // Parse bass note if present
  let bass: string | null = null;
  if (bassPart) {
    const bassIsLowercase = /^[a-g]/.test(bassPart);
    const bassMatch = bassPart.match(/^([a-gA-G](?:#|b)?)(.*)$/);
    if (!bassMatch) throw new Error(`Invalid bass note in chord: ${chord}`);

    bass = bassMatch[1].charAt(0).toUpperCase() + bassMatch[1].slice(1); // Normalize to uppercase
    let bassQuality = bassMatch[2] || '';

    // If bass was lowercase and has no explicit 'm', add 'm' for minor
    if (bassIsLowercase && !bassQuality.startsWith('m')) {
      bassQuality = 'm' + bassQuality;
    }

    // For bass notes, we store the quality as part of the bass string
    if (bassQuality) {
      bass = bass + bassQuality;
    }
  }

  return {
    root,
    quality,
    bass,
  };
}

/**
 * Extract bass note from chord
 * For slash chords (A/F#), returns the bass note (F#)
 * For regular chords (Am, G, C), returns the root note
 * Supports linked chords with arrow (C→G/B becomes C→B)
 */
export function extractBassNote(chord: string): string {
  try {
    // Check for linked chords with arrow (→)
    if (chord.includes('→')) {
      const parts = chord.split('→');
      const bassNotes = parts.map(part => extractBassNote(part.trim()));
      return bassNotes.join('→');
    }

    const { root, bass } = parseChord(chord);

    // If there's an explicit bass note (slash chord), return it
    if (bass) {
      // Extract just the note letter from bass (might include quality like "Am")
      const bassNoteMatch = bass.match(/^([A-G](?:#|b)?)/);
      if (bassNoteMatch) {
        return bassNoteMatch[1];
      }
    }

    // Otherwise return the root note
    return root;
  } catch (err) {
    console.warn(`Failed to extract bass note: ${chord}`, err);
    return chord;
  }
}

/**
 * Calculate shift in semitones between two keys
 */
export function getShift(fromKey: string, toKey: string): number {
  return (noteToIndex(toKey) - noteToIndex(fromKey) + 12) % 12;
}

/**
 * Transpose a single chord
 * Handles both root and bass notes, preserving their qualities (major/minor)
 * Supports linked chords with arrow (B♭→F becomes C→G when transposed up 2 semitones)
 */
export function transposeChord(chord: string, shift: number, targetKey: string): string {
  // Check for linked chords with arrow (→)
  if (chord.includes('→')) {
    const parts = chord.split('→');
    const transposedParts = parts.map(part => transposeChord(part.trim(), shift, targetKey));
    return transposedParts.join('→');
  }

  const { root, quality, bass } = parseChord(chord);

  // Transpose root note
  const newRoot = indexToNote((noteToIndex(root) + shift) % 12, targetKey);

  // Transpose bass note if present
  let newBass: string | null = null;
  if (bass) {
    // Extract just the note letter from bass (might include quality like "Am")
    const bassNoteMatch = bass.match(/^([A-G](?:#|b)?)(.*)?$/);
    if (bassNoteMatch) {
      const bassNote = bassNoteMatch[1]; // e.g., "A"
      const bassQuality = bassNoteMatch[2] || ''; // e.g., "m" or ""

      // Transpose the bass note
      const transposedBassNote = indexToNote((noteToIndex(bassNote) + shift) % 12, targetKey);

      // Reconstruct bass with its quality
      newBass = transposedBassNote + bassQuality;
    }
  }

  return newBass ? `${newRoot}${quality}/${newBass}` : `${newRoot}${quality}`;
}

/**
 * Transpose a list of chords from one key to another
 */
export function transposeChords(chords: string[], fromKey: string, toKey: string): string[] {
  const shift = getShift(fromKey, toKey);
  return chords.map(ch => transposeChord(ch, shift, toKey));
}

/**
 * Transpose chords within song lyrics structure
 */
export function transposeSongLyrics(
  lyrics: { lines: { text: string; chords?: { position: number; chord: string }[] }[] },
  fromKey: string,
  toKey: string
): { lines: { text: string; chords?: { position: number; chord: string }[] }[] } {
  const shift = getShift(fromKey, toKey);

  const transposedLines = lyrics.lines.map(line => {
    if (!line.chords || line.chords.length === 0) {
      return line;
    }

    const transposedChords = line.chords.map(chordAnnotation => ({
      position: chordAnnotation.position,
      chord: transposeChord(chordAnnotation.chord, shift, toKey),
    }));

    return {
      ...line,
      chords: transposedChords,
    };
  });

  return { lines: transposedLines };
}

/**
 * Validate chord format
 * Accepts both uppercase (major) and lowercase (minor) root notes
 */
export function validateChord(chord: string): boolean {
  // Basic validation: chord should start with A-G or a-g, optionally followed by # or b
  // and then optional quality (m, maj, min, dim, aug, sus, add, numbers)
  // Bass note after slash can also be uppercase or lowercase
  const chordRegex = /^[A-Ga-g](#|b)?(m|maj|min|dim|aug|sus|add|[0-9])*(\/[A-Ga-g](#|b)?(m|maj|min|dim|aug|sus|add|[0-9]*)?)?$/;
  return chordRegex.test(chord);
}

/**
 * Get all available note names (for key selection UI)
 */
export function getAllNotes(): { sharps: string[]; flats: string[] } {
  return {
    sharps: NOTES_SHARPS,
    flats: NOTES_FLATS,
  };
}

/**
 * Check if a key prefers flat notation
 */
export function prefersFlats(key: string): boolean {
  return FLAT_KEYS.includes(key);
}

/**
 * Get recommended notes for a key (sharps or flats)
 */
export function getNotesForKey(key: string): string[] {
  return prefersFlats(key) ? NOTES_FLATS : NOTES_SHARPS;
}

export interface CapoSuggestion {
  capoPosition: number;
  playKey: string;
  description: string;
}

export function getCapoSuggestions(currentKey: string): CapoSuggestion[] {
  if (!currentKey) return [];

  const suggestions: CapoSuggestion[] = [];
  const currentIndex = noteToIndex(currentKey.replace(/m$/, ''));
  const isMinor = currentKey.endsWith('m');

  const easyKeys = ['C', 'D', 'E', 'G', 'A', 'Am', 'Dm', 'Em'];

  for (let capo = 1; capo <= 7; capo++) {
    for (const easyKey of easyKeys) {
      const easyIndex = noteToIndex(easyKey.replace(/m$/, ''));
      const resultIndex = (easyIndex + capo) % 12;
      const easyIsMinor = easyKey.endsWith('m');

      if (resultIndex === currentIndex && easyIsMinor === isMinor) {
        suggestions.push({
          capoPosition: capo,
          playKey: easyKey,
          description: `Capo ${capo} — cântă în ${easyKey}`,
        });
      }
    }
  }

  // Deduplicate and sort
  const unique = suggestions.filter((s, i, arr) =>
    arr.findIndex(t => t.capoPosition === s.capoPosition && t.playKey === s.playKey) === i
  );
  return unique.sort((a, b) => a.capoPosition - b.capoPosition);
}
