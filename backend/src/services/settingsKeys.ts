import { CHURCH_MAP_LOCATION_KEY } from '../types/communityMap';
import { ValidationError } from '../utils/errors';
import { sealSecret } from '../utils/secretBox';
import { isModuleKey } from '../modules/modules';
import { hasContrastAgainstWhite, isHexColor } from '../utils/colorContrast';

/** Keys the settings pages may write through PUT /settings. Anything else is refused. */
export const ALLOWED_SETTING_KEYS = [
  // Church identity
  'church_name',
  'church_short_name',
  'church_address',
  'church_locality',
  'church_email',
  'church_phone',
  'church_primary_color',
  'church_accent_color',
  'term_leader',
  'term_leader_plural',
  'membership_commitments',
  'disabled_modules',
  // "New" badge windows
  'new_record_days_members',
  'new_record_days_inventory',
  // Documents
  'max_document_size',
  // AI assistant
  'ai_provider',
  'ai_model',
  'ai_api_key',
  // Passkeys
  'webauthn_enabled',
  'webauthn_platform_authenticators',
  'webauthn_hybrid_authenticators',
  'webauthn_conditional_ui',
  'webauthn_first_login_prompt',
  'webauthn_require_user_verification',
] as const;

/** Settings whose value is never sent to a browser; the API reports only whether they are set. */
export const SECRET_SETTING_KEYS = ['ai_api_key'] as const;

/** The settings as the API returns them: secrets are replaced by a `<key>_set` boolean. */
export function redactSettings(settings: Record<string, string | undefined>): Record<string, string | boolean | undefined> {
  const secrets = new Set<string>(SECRET_SETTING_KEYS);
  const safe: Record<string, string | boolean | undefined> = {};
  for (const [key, value] of Object.entries(settings)) {
    if (!secrets.has(key)) safe[key] = value;
  }
  for (const key of SECRET_SETTING_KEYS) safe[`${key}_set`] = Boolean(settings[key]);
  return safe;
}

/** A blank secret means "keep the saved one", so it is dropped from the update. */
export function withoutBlankSecrets<T extends Record<string, string | undefined>>(settings: T): T {
  const kept: Record<string, string | undefined> = { ...settings };
  for (const key of SECRET_SETTING_KEYS) {
    if (typeof kept[key] === 'string' && kept[key]!.trim() === '') delete kept[key];
  }
  return kept as T;
}

/** A new secret is stored without the spaces a copy and paste often adds. */
export function trimSecrets<T extends Record<string, string | undefined>>(settings: T): T {
  const trimmed: Record<string, string | undefined> = { ...settings };
  for (const key of SECRET_SETTING_KEYS) {
    if (typeof trimmed[key] === 'string') trimmed[key] = trimmed[key]!.trim();
  }
  return trimmed as T;
}

/** Secret settings as stored: encrypted (see utils/secretBox) */
export function sealSecretSettings<T extends Record<string, string | undefined>>(settings: T): T {
  const sealed: Record<string, string | undefined> = { ...settings };
  for (const key of SECRET_SETTING_KEYS) {
    if (typeof sealed[key] === 'string') sealed[key] = sealSecret(sealed[key]!);
  }
  return sealed as T;
}

/** Internal: never sent to a browser and never written through PUT /settings */
export const PENDING_PROXY_KEY = 'proxy_restore_pending';

/** Internal: a hash of the secrets in the last recovery kit downloaded; never sent to a browser */
export const RECOVERY_KIT_FINGERPRINT_KEY = 'recovery_kit_fingerprint';

/** Written only by the server: the dedicated endpoints for signatories and the logo. */
export const SERVER_MANAGED_SETTING_KEYS = [
  'senior_pastor_member_id',
  'secretary_member_id',
  'church_logo_version',
  CHURCH_MAP_LOCATION_KEY,
  PENDING_PROXY_KEY, // the proxy config to put back if a restart interrupts the domain step
  'public_domain', // written by the setup wizard's domain step only
  RECOVERY_KIT_FINGERPRINT_KEY, // written when an admin downloads the recovery kit
] as const;

const MAX_VALUE_LENGTH = 2000;
const MAX_TERM_LENGTH = 40;
const MAX_LIST_ITEMS = 50;
const MAX_LIST_ITEM_LENGTH = 500;

function parseStringList(value: string, label: string): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new ValidationError(`${label} nu este o listă validă`);
  }
  if (
    !Array.isArray(parsed) ||
    parsed.length > MAX_LIST_ITEMS ||
    parsed.some(item => typeof item !== 'string' || item.length > MAX_LIST_ITEM_LENGTH)
  ) {
    throw new ValidationError(`${label} nu este o listă validă`);
  }
}

/** The leader's singular and plural go together: both filled in or both blank, never one without the other */
function validateTermPair(settings: Record<string, unknown>): void {
  const one = settings.term_leader;
  const many = settings.term_leader_plural;
  if (one === undefined && many === undefined) return;
  const filled = (value: unknown) => typeof value === 'string' && value.trim() !== '';
  if (filled(one) !== filled(many) || (one === undefined) !== (many === undefined)) {
    throw new ValidationError('Completați ambele denumiri, la singular și la plural, sau lăsați-le pe amândouă goale');
  }
}

/** The leader's titles are stored without the spaces around them */
export function trimTerms<T extends Record<string, string | undefined>>(settings: T): T {
  const trimmed: Record<string, string | undefined> = { ...settings };
  for (const key of ['term_leader', 'term_leader_plural']) {
    if (typeof trimmed[key] === 'string') trimmed[key] = trimmed[key]!.trim();
  }
  return trimmed as T;
}

function validateColor(key: string, value: string): void {
  if (value === '') return; // empty means "use the default"
  if (!isHexColor(value)) {
    throw new ValidationError('Culoarea trebuie să fie în formatul #rrggbb, de exemplu #334155');
  }
  if (key === 'church_primary_color' && !hasContrastAgainstWhite(value)) {
    throw new ValidationError('Culoarea principală este prea deschisă: textul alb de pe ea nu s-ar citi bine. Alegeți o culoare mai închisă.');
  }
}

/** Throws a ValidationError unless every key is allowed and every value is acceptable. */
export function validateSettingsUpdate(settings: unknown): void {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new ValidationError('Setările trimise nu sunt valide');
  }
  const allowed = new Set<string>(ALLOWED_SETTING_KEYS);
  validateTermPair(settings as Record<string, unknown>);
  for (const [key, value] of Object.entries(settings)) {
    if (!allowed.has(key)) throw new ValidationError(`Setarea „${key}” nu poate fi modificată`);
    if (value === undefined) continue;
    if (typeof value !== 'string') throw new ValidationError(`Valoarea setării „${key}” trebuie să fie text`);
    if (value.length > MAX_VALUE_LENGTH) throw new ValidationError(`Valoarea setării „${key}” este prea lungă`);
    if (key === 'church_primary_color' || key === 'church_accent_color') validateColor(key, value);
    if ((key === 'term_leader' || key === 'term_leader_plural') && value.trim().length > MAX_TERM_LENGTH) {
      throw new ValidationError('Denumirea este prea lungă');
    }
    if (key === 'membership_commitments' && value !== '') parseStringList(value, 'Lista angajamentelor');
    if (key === 'disabled_modules' && value !== '') {
      parseStringList(value, 'Lista modulelor dezactivate');
      if (!(JSON.parse(value) as string[]).every(isModuleKey)) throw new ValidationError('Lista conține un modul necunoscut');
    }
  }
}
