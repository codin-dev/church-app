import { API_BASE } from './apiBase';
import { ModuleKey, parseDisabledModules } from './modules';
import { DEFAULT_LEADER_TITLE, DEFAULT_LEADER_TITLE_PLURAL } from './leaderWords';
import { DEFAULT_ACCENT_COLOR, DEFAULT_PRIMARY_COLOR, safeColor } from './theme';

export type ChurchIdentity = {
  name: string;
  shortName: string;
  address: string;
  locality: string;
  primaryColor: string;
  accentColor: string;
  /** Version of the uploaded logo, empty when the church has no logo. */
  logoVersion: string;
  /** What the church calls its leader (Pastor by default), singular and plural. */
  leaderTitle: string;
  leaderTitlePlural: string;
  /** What a new member commits to respect; empty when the church lists none. */
  commitments: string[];
  /** Modules the church switched off; empty when everything is on. */
  disabledModules: ModuleKey[];
};

export const EMPTY_CHURCH_IDENTITY: ChurchIdentity = {
  name: '',
  shortName: '',
  address: '',
  locality: '',
  primaryColor: DEFAULT_PRIMARY_COLOR,
  accentColor: DEFAULT_ACCENT_COLOR,
  logoVersion: '',
  leaderTitle: DEFAULT_LEADER_TITLE,
  leaderTitlePlural: DEFAULT_LEADER_TITLE_PLURAL,
  commitments: [],
  disabledModules: [],
};

export const FALLBACK_CHURCH_TITLE = 'Portalul bisericii';
export const FALLBACK_CHURCH_SHORT_NAME = 'Portal';

/** Public base of the API as the browser sees it (already includes /api/v1). */
export function publicApiBase(): string {
  return API_BASE;
}

/** Reads the `v` parameter of the logo URL sent by the API. */
function logoVersionOf(logoUrl: string): string {
  if (!logoUrl) return '';
  try {
    return new URL(logoUrl, 'http://placeholder.invalid').searchParams.get('v') || '';
  } catch {
    return '';
  }
}

/** Keeps only the known fields, so a malformed response never breaks rendering. */
export function parseChurchIdentity(payload: unknown): ChurchIdentity {
  const data = (payload as { data?: Record<string, unknown> } | null)?.data;
  if (!data || typeof data !== 'object') return EMPTY_CHURCH_IDENTITY;
  const read = (key: string) => (typeof data[key] === 'string' ? (data[key] as string).trim() : '');
  return {
    name: read('name'),
    shortName: read('shortName'),
    address: read('address'),
    locality: read('locality'),
    primaryColor: safeColor(read('primaryColor'), DEFAULT_PRIMARY_COLOR),
    accentColor: safeColor(read('accentColor'), DEFAULT_ACCENT_COLOR),
    logoVersion: logoVersionOf(read('logoUrl')),
    leaderTitle: read('leaderTitle') || DEFAULT_LEADER_TITLE,
    leaderTitlePlural: read('leaderTitlePlural') || DEFAULT_LEADER_TITLE_PLURAL,
    commitments: Array.isArray(data.commitments)
      ? data.commitments.filter((item): item is string => typeof item === 'string' && item.trim() !== '').map(item => item.trim())
      : [],
    disabledModules: parseDisabledModules(data.disabledModules),
  };
}

/** URL of the uploaded logo, or an empty string when there is none. */
export function churchLogoSrc(identity: Pick<ChurchIdentity, 'logoVersion'>): string {
  return identity.logoVersion
    ? `${publicApiBase()}/public/church/logo?v=${encodeURIComponent(identity.logoVersion)}`
    : '';
}

/** URL of a generated icon variant (192, 512, maskable-512, 180, 64), versioned so a new logo is never stale. */
export function churchIconSrc(variant: string, identity: Pick<ChurchIdentity, 'logoVersion'>): string {
  return `${publicApiBase()}/public/church/icon/${variant}?v=${encodeURIComponent(identity.logoVersion)}`;
}

/** Server-side read of the church identity. Never throws: any failure yields the defaults. */
export async function getChurchIdentity(): Promise<ChurchIdentity> {
  const baseUrl = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL;
  if (!baseUrl) return EMPTY_CHURCH_IDENTITY;
  try {
    const response = await fetch(`${baseUrl}/public/church`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(2000) });
    if (!response.ok) return EMPTY_CHURCH_IDENTITY;
    return parseChurchIdentity(await response.json());
  } catch {
    return EMPTY_CHURCH_IDENTITY;
  }
}
