/**
 * Chord Numbering System (Nashville Number System)
 * Converts letter-based chord notation to number-based notation
 */

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

// Enharmonic equivalents (rare but valid in certain keys)
const ENHARMONICS: { [key: string]: number } = {
  'B#': 0,  // B# = C
  'Cb': 11, // Cb = B
  'E#': 5,  // E# = F
  'Fb': 4,  // Fb = E
};

/**
 * Get note index (0-11) from note name
 * Handles: C, C#, Db, etc., plus enharmonics like Cb, B#, E#, Fb
 */
function noteToIndex(note: string): number {
  // Normalize: uppercase first letter, keep rest (for b and #)
  const normalized = note.length > 0 ? note[0].toUpperCase() + note.substring(1) : note;

  // Check enharmonics first
  if (ENHARMONICS[normalized] !== undefined) {
    return ENHARMONICS[normalized];
  }

  // Handle both sharps and flats
  let idx = NOTES.indexOf(normalized);
  if (idx !== -1) return idx;

  idx = NOTES_FLAT.indexOf(normalized);
  if (idx !== -1) return idx;

  return -1;
}

/**
 * Parse chord to extract root note and quality
 * Supports lowercase for minor chords (e.g., "f" = "Fm", "F/a" = "F/Am")
 */
function parseChord(chord: string): { root: string; quality: string; bass: string | null } {
  // Handle slash chords (e.g., "C/G", "F/a")
  const parts = chord.split('/');
  const mainChord = parts[0];
  let bass = parts[1] || null;
  let bassQuality = '';

  // Parse bass note (if it's lowercase, it's minor)
  if (bass) {
    const bassIsLowercase = bass[0] === bass[0].toLowerCase() && bass[0] !== bass[0].toUpperCase();
    if (bassIsLowercase) {
      bass = bass[0].toUpperCase() + bass.substring(1);
      if (!bass.includes('m')) {
        bassQuality = 'm';
      }
    }
  }

  let root = '';
  let quality = '';
  let isLowercase = false;

  // Extract root note (1-2 characters: C, C#, Db, Bb, etc.)
  // First, check if we have a 2-character note (note + # or b)
  if (mainChord.length >= 2 && (mainChord[1] === '#' || mainChord[1] === 'b')) {
    // Uppercase first character + keep accidental
    const twoChar = mainChord[0].toUpperCase() + mainChord[1];
    // Check if it's a valid 2-character note (standard or enharmonic)
    if (NOTES.includes(twoChar) || NOTES_FLAT.includes(twoChar) || ENHARMONICS[twoChar] !== undefined) {
      root = twoChar;
      quality = mainChord.substring(2);
      // For 2-char notes, lowercase doesn't apply
      isLowercase = false;
    } else {
      // Single character note
      root = mainChord.substring(0, 1).toUpperCase();
      quality = mainChord.substring(1);
      // Check if it was lowercase (indicates minor)
      isLowercase = mainChord[0] === mainChord[0].toLowerCase() && mainChord[0] !== mainChord[0].toUpperCase();
    }
  } else {
    // Single character note
    root = mainChord.substring(0, 1).toUpperCase();
    quality = mainChord.substring(1);
    // Check if it was lowercase (indicates minor)
    isLowercase = mainChord[0] === mainChord[0].toLowerCase() && mainChord[0] !== mainChord[0].toUpperCase();
  }

  // If lowercase and no 'm' already, add 'm' for minor
  if (isLowercase && !quality.includes('m')) {
    quality = 'm' + quality;
  }

  return { root, quality, bass: bass ? bass + bassQuality : null };
}

/**
 * The chord text is typed by users and the result is used as HTML, so every character that could start
 * markup or end an attribute becomes an entity. None of these entities contains 'b' or '#', which are
 * replaced by musical symbols afterwards.
 */
export function escapeChordText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** HTML for one chord above the lyrics: number notation with superscripts, or the chord as text with ♭ and ♯ */
export function chordDisplayHtml(chord: string, useNumberNotation: boolean, songKey: string): string {
  if (useNumberNotation) return chordToNumber(chord, songKey);
  return escapeChordText(chord).replace(/#/g, '♯').replace(/b/g, '♭');
}

/**
 * Format chord quality with superscript for extensions and musical symbols
 * Used ONLY for Nashville notation
 * Examples: "7" -> "<sup>7</sup>", "maj7" -> "maj<sup>7</sup>", "m7" -> "m<sup>7</sup>"
 * Also replaces 'b' with '♭' and '#' with '♯'
 */
function formatChordQualityNashville(quality: string): string {
  if (!quality) return '';

  // Pattern: match numbers and extensions that should be superscript
  // This includes: 7, 9, 11, 13, maj7, add9, sus4, 6, etc.
  let formatted = escapeChordText(quality).replace(
    /(maj|min|add|sus|dim|aug)?(\d+)/g,
    (_match, prefix, number) => {
      prefix = prefix || '';
      return `${prefix}<sup>${number}</sup>`;
    }
  );

  // Replace b with ♭ (flat symbol) and # with ♯ (sharp symbol)
  formatted = formatted.replace(/b/g, '♭').replace(/#/g, '♯');

  return formatted;
}

/**
 * Convert chord from letter notation to number notation based on key
 * Uses Nashville Number System (major scale degrees)
 * Examples:
 *   In key of C: "C" -> "1", "Dm" -> "2m", "Em" -> "3m", "F" -> "4", "G" -> "5", "Am" -> "6m"
 *   In key of G: "G" -> "1", "Am" -> "2m", "Bm" -> "3m", "C" -> "4", "D" -> "5", "Em" -> "6m"
 */
export function chordToNumber(chord: string, key: string): string {
  if (!chord || !key) return escapeChordText(chord ?? '');

  const { root, quality, bass } = parseChord(chord);

  const keyIndex = noteToIndex(key);
  const rootIndex = noteToIndex(root);

  if (keyIndex === -1 || rootIndex === -1) {
    return escapeChordText(chord); // The original, as text, if we can't parse it
  }

  // Calculate semitone distance from key
  const semitones = (rootIndex - keyIndex + 12) % 12;

  // Map semitones to scale degrees (based on major scale)
  const semitoneToScaleDegree: { [key: number]: string } = {
    0: '1',    // Tonic
    1: 'b2',   // Flat 2 (rare)
    2: '2',    // 2nd degree
    3: 'b3',   // Flat 3 (relative minor of 1)
    4: '3',    // 3rd degree
    5: '4',    // 4th degree
    6: 'b5',   // Tritone
    7: '5',    // 5th degree
    8: 'b6',   // Flat 6
    9: '6',    // 6th degree
    10: 'b7',  // Flat 7
    11: '7',   // 7th degree (leading tone)
  };

  let scaleDegree = semitoneToScaleDegree[semitones] || semitones.toString();

  // Replace b with ♭ and # with ♯ in scale degree
  scaleDegree = scaleDegree.replace(/b/g, '♭').replace(/#/g, '♯');

  // Build number notation with superscript for extensions
  let numberNotation = scaleDegree + formatChordQualityNashville(quality);

  // Add bass if present
  if (bass) {
    // Extract just the note from bass (it might have quality like "Am")
    let bassNote = bass;
    let bassQualitySuffix = '';

    if (bass.length >= 2 && (bass[1] === '#' || bass[1] === 'b')) {
      bassNote = bass.substring(0, 2);
      bassQualitySuffix = bass.substring(2);
    } else {
      bassNote = bass.substring(0, 1);
      bassQualitySuffix = bass.substring(1);
    }

    const bassIndex = noteToIndex(bassNote);
    if (bassIndex !== -1) {
      const bassSemitones = (bassIndex - keyIndex + 12) % 12;
      let bassScaleDegree = semitoneToScaleDegree[bassSemitones] || bassSemitones.toString();
      // Replace b with ♭ and # with ♯ in bass scale degree
      bassScaleDegree = bassScaleDegree.replace(/b/g, '♭').replace(/#/g, '♯');
      numberNotation += `/${bassScaleDegree}${formatChordQualityNashville(bassQualitySuffix)}`;
    }
  }

  return numberNotation;
}
