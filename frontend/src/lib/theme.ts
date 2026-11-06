import type { ChurchIdentity } from './churchIdentity';

export const DEFAULT_PRIMARY_COLOR = '#334155';
export const DEFAULT_ACCENT_COLOR = '#b45309';

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR.test(value);
}

/** Returns the color when it is a plain #rrggbb, otherwise the fallback: the value ends up inside CSS. */
export function safeColor(value: unknown, fallback: string): string {
  return isHexColor(value) ? value.toLowerCase() : fallback;
}

/** The CSS that defines the two church colors. Anything that is not a plain #rrggbb falls back to the default. */
export function themeCss(identity: Pick<ChurchIdentity, 'primaryColor' | 'accentColor'>): string {
  const primary = safeColor(identity.primaryColor, DEFAULT_PRIMARY_COLOR);
  const accent = safeColor(identity.accentColor, DEFAULT_ACCENT_COLOR);
  return `:root{--church-primary:${primary};--church-accent:${accent};}`;
}
