const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export const MIN_TEXT_CONTRAST = 4.5;

/** Only the strict `#rrggbb` form: the value ends up inside CSS, so nothing else is accepted. */
export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR.test(value);
}

function channel(value: number): number {
  const s = value / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** WCAG contrast ratio between two `#rrggbb` colors, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Whether white text on this color reaches the WCAG AA ratio for normal text. */
export function hasContrastAgainstWhite(hex: string): boolean {
  return contrastRatio(hex, '#ffffff') >= MIN_TEXT_CONTRAST;
}
