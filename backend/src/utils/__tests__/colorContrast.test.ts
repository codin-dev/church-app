import { describe, expect, it } from 'vitest';
import { contrastRatio, hasContrastAgainstWhite, isHexColor } from '../colorContrast';

describe('colorContrast', () => {
  it('accepts only #rrggbb', () => {
    expect(isHexColor('#334155')).toBe(true);
    for (const bad of ['red', '#12', '#abc', '#000;}body{', '334155', '', null, 5]) {
      expect(isHexColor(bad)).toBe(false);
    }
  });

  it('computes the WCAG ratio', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
  });

  it('checks contrast against white at 4.5', () => {
    expect(hasContrastAgainstWhite('#334155')).toBe(true);
    expect(hasContrastAgainstWhite('#ffff00')).toBe(false);
  });
});
