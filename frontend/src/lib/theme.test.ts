// Run with: node --test src/lib/theme.test.ts (Node 22.18+ strips the types itself)
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ACCENT_COLOR, DEFAULT_PRIMARY_COLOR, themeCss } from './theme.ts';

test('themeCss writes valid colors as they are', () => {
  assert.equal(
    themeCss({ primaryColor: '#1A2B3C', accentColor: '#abcdef' }),
    ':root{--church-primary:#1a2b3c;--church-accent:#abcdef;}',
  );
});

test('themeCss never lets anything but #rrggbb into the style', () => {
  const hostile = ['red', '#12', '#12345g', '#000;}body{display:none', 'url(x)', '</style><script>x</script>', '', ' #334155', '#3341555'];
  for (const value of hostile) {
    const css = themeCss({ primaryColor: value, accentColor: value });
    assert.equal(css, `:root{--church-primary:${DEFAULT_PRIMARY_COLOR};--church-accent:${DEFAULT_ACCENT_COLOR};}`, value);
  }
});

test('themeCss survives non-string values', () => {
  const css = themeCss({ primaryColor: undefined as unknown as string, accentColor: null as unknown as string });
  assert.match(css, /^:root\{--church-primary:#[0-9a-f]{6};--church-accent:#[0-9a-f]{6};\}$/);
});
