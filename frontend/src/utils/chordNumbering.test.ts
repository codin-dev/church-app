// Run with: node --test src/utils/chordNumbering.test.ts (Node 22.18+ strips the types itself)
import test from 'node:test';
import assert from 'node:assert/strict';
import { chordDisplayHtml, chordToNumber } from './chordNumbering.ts';

const HOSTILE = ['<img src=x onerror=alert(1)>', 'C<script>x</script>', 'G/<b>x', 'Am"onmouseover="x', "D'><svg onload=x>"];

// The only markup a chord may produce is <sup> around a number
const onlySup = (html: string) => html.replace(/<\/?sup>/g, '');

test('number notation keeps its superscripts', () => {
  assert.equal(chordToNumber('G7', 'C'), '5<sup>7</sup>');
  assert.equal(chordToNumber('Am7/G', 'C'), '6m<sup>7</sup>/5');
});

test('number notation never lets markup from the chord text through', () => {
  for (const chord of HOSTILE) {
    for (const key of ['C', 'G', '']) {
      const html = chordToNumber(chord, key);
      assert.doesNotMatch(onlySup(html), /[<>"']/, `${chord} in ${key || 'no key'} gave ${html}`);
    }
  }
});

test('letter notation shows the chord as text with musical symbols', () => {
  assert.equal(chordDisplayHtml('Bb', false, 'C'), 'B♭');
  assert.equal(chordDisplayHtml('F#m', false, 'C'), 'F♯m');
  for (const chord of HOSTILE) {
    assert.doesNotMatch(onlySup(chordDisplayHtml(chord, false, 'C')), /[<>"']/);
    assert.doesNotMatch(onlySup(chordDisplayHtml(chord, true, 'C')), /[<>"']/);
  }
});
