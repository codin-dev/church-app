import { describe, expect, it } from 'vitest';
import { chordToNumber } from '../chordNumbering';

const HOSTILE = ['<img src=x onerror=alert(1)>', 'C<script>x</script>', 'G/<b>x', 'Am"onmouseover="x', "D'><svg onload=x>"];

// The song PDF is HTML rendered by Chromium: the only markup a chord may produce is <sup> around a number
describe('chordToNumber (song PDF)', () => {
  it('keeps the superscripts of number notation', () => {
    expect(chordToNumber('G7', 'C')).toBe('5<sup>7</sup>');
    expect(chordToNumber('Am7/G', 'C')).toBe('6m<sup>7</sup>/5');
  });

  it('never lets markup from the chord text through', () => {
    for (const chord of HOSTILE) {
      for (const key of ['C', 'G', '']) {
        expect(chordToNumber(chord, key).replace(/<\/?sup>/g, '')).not.toMatch(/[<>"']/);
      }
    }
  });
});
