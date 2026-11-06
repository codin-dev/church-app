import { empty } from './empty';
import { evangelical } from './evangelical';
import { pentecostal } from './pentecostal';
import { STARTER_TEMPLATE_KEYS, type StarterTemplate, type StarterTemplateKey } from './types';

export { STARTER_TEMPLATE_KEYS };
export type { StarterTemplate, StarterTemplateKey };

const TEMPLATES: Record<StarterTemplateKey, StarterTemplate> = { pentecostal, evangelical, empty };

export const isStarterTemplateKey = (value: unknown): value is StarterTemplateKey =>
  typeof value === 'string' && (STARTER_TEMPLATE_KEYS as readonly string[]).includes(value);

/** The template for a key, or null when the key is unknown */
export function getStarterTemplate(key: unknown): StarterTemplate | null {
  return isStarterTemplateKey(key) ? TEMPLATES[key] : null;
}
