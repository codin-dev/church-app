/**
 * Client-side Chord Transposition Utility
 * Transposes chords between different musical keys
 */

const NOTES_SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTES_FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

// Keys that prefer flats notation
const FLAT_KEYS = ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb', 'Fm', 'Bbm', 'Ebm', 'Abm', 'Dbm', 'Gbm', 'Cbm'];

/**
 * Get the semitone shift from one key to another
 */
export function getShift(fromKey: string, toKey: string): number {
  const fromIndex = noteToIndex(fromKey);
  const toIndex = noteToIndex(toKey);
  return (toIndex - fromIndex + 12) % 12;
}

/**
 * Get the index (0-11) of a note
 */
function noteToIndex(note: string): number {
  const base = note.replace(/[^A-G#b]/g, '');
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
 * Parse chord into root, quality, and bass
 */
function parseChord(chord: string): { root: string; quality: string; bass: string | null } {
  // Handle lowercase = minor convention
  if (chord[0] && chord[0] === chord[0].toLowerCase() && /[a-g]/.test(chord[0])) {
    const upperChord = chord[0].toUpperCase() + chord.slice(1);
    if (!/m/.test(chord.slice(1))) {
      chord = upperChord + 'm' + chord.slice(1);
    } else {
      chord = upperChord;
    }
  }

  // Split by slash for bass notes
  const parts = chord.split('/');
  const mainChord = parts[0];
  const bass = parts[1] || null;

  // Extract root note (C, C#, Db, etc.)
  const rootMatch = mainChord.match(/^([A-G][#b]?)/);
  if (!rootMatch) throw new Error(`Invalid chord: ${chord}`);

  const root = rootMatch[1];
  const quality = mainChord.slice(root.length);

  return { root, quality, bass };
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
      const bassParsed = parseChord(bass);
      return bassParsed.root;
    }

    // Otherwise return the root note
    return root;
  } catch (err) {
    console.warn(`Failed to extract bass note: ${chord}`, err);
    return chord;
  }
}

/**
 * Transpose a single chord by semitone shift
 * Supports linked chords with arrow (B♭→F becomes C→G when transposed up 2 semitones)
 */
export function transposeChord(chord: string, shift: number, targetKey: string): string {
  if (shift === 0) return chord;

  try {
    // Check for linked chords with arrow (→)
    if (chord.includes('→')) {
      const parts = chord.split('→');
      const transposedParts = parts.map(part => transposeChord(part.trim(), shift, targetKey));
      return transposedParts.join('→');
    }

    const { root, quality, bass } = parseChord(chord);

    // Transpose root
    const rootIndex = noteToIndex(root);
    const newRootIndex = (rootIndex + shift + 12) % 12;
    const newRoot = indexToNote(newRootIndex, targetKey);

    // Transpose bass if present
    let newBass = bass;
    if (bass) {
      const bassParsed = parseChord(bass);
      const bassIndex = noteToIndex(bassParsed.root);
      const newBassIndex = (bassIndex + shift + 12) % 12;
      const transposedBassRoot = indexToNote(newBassIndex, targetKey);
      newBass = transposedBassRoot + bassParsed.quality;
    }

    // Reconstruct chord
    const result = newRoot + quality + (newBass ? '/' + newBass : '');
    return result;
  } catch (err) {
    console.warn(`Failed to transpose chord: ${chord}`, err);
    return chord;
  }
}

/**
 * Transpose all chords in a ParsedSong
 */
export interface ChordAnnotation {
  position: number;
  chord: string;
}

export interface LyricsLine {
  text: string;
  chords?: ChordAnnotation[];
}

export interface Section {
  type: 'verse' | 'chorus' | 'bridge' | 'instrumental' | 'intro' | 'outro' | 'tab';
  label?: string;
  lines: LyricsLine[];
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
  sections: Section[];
}

export function transposeParsedSong(
  song: ParsedSong,
  fromKey: string,
  toKey: string
): ParsedSong {
  if (fromKey === toKey) return song;

  const shift = getShift(fromKey, toKey);

  const transposedSections = song.sections.map(section => ({
    ...section,
    lines: section.lines.map(line => ({
      ...line,
      chords: line.chords?.map(chord => ({
        ...chord,
        chord: transposeChord(chord.chord, shift, toKey),
      })),
    })),
  }));

  return {
    ...song,
    metadata: {
      ...song.metadata,
      key: toKey,
    },
    sections: transposedSections,
  };
}

/**
 * Transpose key by semitone steps (positive or negative)
 */
export function transposeKeyBySteps(currentKey: string, steps: number): string {
  const currentIndex = noteToIndex(currentKey.replace(/m$/, ''));
  const newIndex = (currentIndex + steps + 12) % 12;
  const isMinor = currentKey.endsWith('m');

  // Determine whether to use sharps or flats based on the target key
  const targetKey = currentKey; // Use current key preference
  const newRoot = indexToNote(newIndex, targetKey);

  return isMinor ? newRoot + 'm' : newRoot;
}

/**
 * Calculate capo suggestions for guitarists
 * Logic: When you transpose from ORIGINAL to TRANSPOSED key,
 * suggest capo positions to play the ORIGINAL (easy) chords
 * but sound like the TRANSPOSED key.
 *
 * Example: Original C → Transposed F
 * Suggestion: "Capo 5 - cântă în C" (play C chords with capo 5 = sounds like F)
 */
export interface CapoSuggestion {
  capoPosition: number;
  playKey: string;
  description: string;
}

export function getCapoSuggestions(transposedKey: string, originalKey: string): CapoSuggestion[] {
  if (!originalKey) return [];

  const suggestions: CapoSuggestion[] = [];
  const originalIndex = noteToIndex(originalKey.replace(/m$/, ''));
  const transposedIndex = noteToIndex(transposedKey.replace(/m$/, ''));
  const isMinor = originalKey.endsWith('m');

  // Calculate semitone difference
  const semitonesDiff = (transposedIndex - originalIndex + 12) % 12;

  // Try capo positions 1-7 (practical range for guitar)
  for (let capo = 1; capo <= 7; capo++) {
    // If we put capo at this position and play original key,
    // what key does it sound like?
    const resultIndex = (originalIndex + capo) % 12;

    // Does it match our transposed key?
    if (resultIndex === transposedIndex) {
      suggestions.push({
        capoPosition: capo,
        playKey: originalKey,
        description: `Capo ${capo} - cântă în ${originalKey}`,
      });
    }
  }

  // Also check if original key is easy and suggest alternative easy keys
  const easyKeys = ['C', 'D', 'E', 'G', 'A', 'Am', 'Dm', 'Em'];

  for (let capo = 1; capo <= 7; capo++) {
    for (const easyKey of easyKeys) {
      const easyIndex = noteToIndex(easyKey.replace(/m$/, ''));
      const resultIndex = (easyIndex + capo) % 12;

      if (resultIndex === transposedIndex && easyKey !== originalKey) {
        const easyIsMinor = easyKey.endsWith('m');
        if (easyIsMinor === isMinor) { // Match major/minor
          suggestions.push({
            capoPosition: capo,
            playKey: easyKey,
            description: `Capo ${capo} - cântă în ${easyKey}`,
          });
        }
      }
    }
  }

  // Remove duplicates and sort by capo position
  const uniqueSuggestions = suggestions.filter((s, i, arr) =>
    arr.findIndex(t => t.capoPosition === s.capoPosition && t.playKey === s.playKey) === i
  );

  return uniqueSuggestions.sort((a, b) => a.capoPosition - b.capoPosition);
}
