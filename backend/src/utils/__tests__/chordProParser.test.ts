/**
 * ChordPro Parser Tests
 */

import { describe, it, expect } from 'vitest';
import { parseChordPro, validateChordPro, serializeToChordPro } from '../chordProParser';

// Test data
const simpleSong = `{title: Amazing Grace}
{artist: John Newton}
{key: G}
{tempo: 90}

{start_of_verse: Verse 1}
[G]Amazing [C]grace, how [G]sweet the sound
That [D]saved a wretch like [G]me
{end_of_verse}

{start_of_chorus}
[G]Hallelujah, [C]Hallelujah
[D]Hallelujah, [G]Amen
{end_of_chorus}`;

const romanianSong = `{title: De n-ai fi Tu de partea noastră}
{artist: Doru Gîrboan}
{key: A}

{start_of_verse: Strofa 1}
[A]De n-ai fi Tu de [D]partea noastră,
[E]Am fi ca praful luat de [A]vânt
{end_of_verse}`;

const chordTestSong = `{title: Chord Test}
{key: C}

{start_of_verse}
[C]Major [Cm]Minor [C7]Seventh [Cmaj7]Major7
[Csus4]Sus4 [Cdim]Diminished [Caug]Augmented
[C/G]Slash chord [F/a]Slash with minor bass
{end_of_verse}`;

const invalidChordPro = `{title: Invalid Test
[Unclosed chord bracket
{start_of_verse}
Some lyrics
Missing end_of_verse`;

describe('ChordPro Parser', () => {
  it('parses simple song with metadata and sections', () => {
    const parsed = parseChordPro(simpleSong);
    expect(parsed.metadata.title).toBe('Amazing Grace');
    expect(parsed.metadata.artist).toBe('John Newton');
    expect(parsed.metadata.key).toBe('G');
    expect(parsed.metadata.tempo).toBe(90);
    expect(parsed.sections).toHaveLength(2);
  });

  it('parses song with Romanian diacritics', () => {
    const parsed = parseChordPro(romanianSong);
    expect(parsed.metadata.title).toBe('De n-ai fi Tu de partea noastră');
    expect(parsed.metadata.artist).toBe('Doru Gîrboan');
  });

  it('parses various chord types', () => {
    const parsed = parseChordPro(chordTestSong);
    const chords = parsed.sections[0].lines.flatMap(line => line.chords.map(c => c.chord));
    expect(chords).toContain('C');
    expect(chords).toContain('Cm');
    expect(chords).toContain('C7');
    expect(chords).toContain('Cmaj7');
    expect(chords).toContain('Csus4');
    expect(chords).toContain('C/G');
  });

  it('validates invalid ChordPro', () => {
    const validation = validateChordPro(invalidChordPro);
    expect(validation.valid).toBe(false);
    expect(validation.errors.length).toBeGreaterThan(0);
  });

  it('supports bi-directional conversion (parse → serialize → parse)', () => {
    const parsed = parseChordPro(simpleSong);
    const serialized = serializeToChordPro(parsed);
    const reparsed = parseChordPro(serialized);

    expect(reparsed.metadata).toEqual(parsed.metadata);
    expect(reparsed.sections).toHaveLength(parsed.sections.length);
  });
});
