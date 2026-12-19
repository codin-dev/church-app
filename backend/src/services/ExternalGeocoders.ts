import type { Address, Match } from '../types/geocoding';

export const externalSources = ['tomtom', 'geoapify'] as const;
export type ExternalSource = typeof externalSources[number];
export type Source = 'local' | ExternalSource;
export type SourceMatch = Match | { status: 'unavailable' | 'quota' };
export type SourceResult = { source: Source; result: SourceMatch };
export type ExternalProvider = (address: Address) => Promise<SourceMatch>;

function normalize(value: unknown): string {
  return typeof value === 'string'
    ? value.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase().replace(/\s+/g, ' ')
    : '';
}

function streetKey(value: unknown) {
  return normalize(value).replace(/^(strada|str\.?)[ ]+/, '');
}

function numberKey(value: unknown) {
  return normalize(value).replace(/\s+/g, '');
}

// Only the dedicated address fields leave the server. Strip unit annotations
// that may also have been typed into a street or house-number field.
function externalAddress(input: Address): Address {
  const clean = (value: string) => value.split(/[,;\r\n]|\b(?:bloc(?:ul)?|bl|scara|scară|sc|etaj(?:ul)?|et|apartament(?:ul)?|apt?|interfon)(?:\.?\s+|[.:#](?=\d))/iu, 1)[0].trim();
  const number = clean(input.number).split('/', 1)[0].trim();
  return {
    city: clean(input.city),
    street: clean(input.street),
    number: /^\d{1,6}\s*[a-z]?(?:-\d{1,6}\s*[a-z]?)?$/i.test(number) ? number : '',
  };
}

type Candidate = {
  latitude?: unknown; longitude?: unknown; city?: unknown; street?: unknown; number?: unknown;
  kind: 'house' | 'street' | 'locality' | null;
};

function matches(candidate: Candidate, address: Address): Match {
  const { latitude, longitude, kind } = candidate;
  if (!kind || typeof latitude !== 'number' || typeof longitude !== 'number' ||
      !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > 85.051128 || Math.abs(longitude) > 180 ||
      normalize(candidate.city) !== normalize(address.city)) return { status: 'unmatched' };

  const street = !!address.street && streetKey(candidate.street) === streetKey(address.street);
  const number = !!address.number && numberKey(candidate.number) === numberKey(address.number);
  const precision = kind === 'house' && street && number ? 'house'
    : kind !== 'locality' && street ? 'street' : 'locality';
  return { status: 'located', latitude, longitude, precision };
}

const priority = { locality: 0, street: 1, house: 2 } as const;

function choose(candidates: Candidate[], address: Address): Match {
  const points = candidates.map(candidate => matches(candidate, address))
    .filter((match): match is Extract<Match, { status: 'located' }> => match.status === 'located');
  points.sort((a, b) => priority[b.precision] - priority[a.precision]);
  const first = points[0];
  if (!first) return { status: 'unmatched' };
  if (points.some(point => point.precision === first.precision &&
    (Math.abs(point.latitude - first.latitude) > 0.0005 || Math.abs(point.longitude - first.longitude) > 0.0005))) {
    return { status: 'ambiguous' };
  }
  return first;
}

function requestUrl(source: ExternalSource, address: Address, credential: string) {
  if (source === 'tomtom') {
    const query = [address.street, address.number, address.city].filter(Boolean).join(' ');
    const url = new URL(`https://api.tomtom.com/search/2/geocode/${encodeURIComponent(query)}.json`);
    url.search = new URLSearchParams({ key: credential, countrySet: 'RO', limit: '5' }).toString();
    return url;
  }
  const url = new URL('https://api.geoapify.com/v1/geocode/search');
  url.search = new URLSearchParams({
    apiKey: credential, city: address.city, street: address.street, housenumber: address.number,
    filter: 'countrycode:ro', format: 'json', limit: '5',
  }).toString();
  return url;
}

function parseCandidates(source: ExternalSource, payload: unknown): Candidate[] {
  const entries = (payload as { results?: unknown } | null)?.results;
  if (!Array.isArray(entries)) throw new Error('Invalid geocoding response');
  return entries.filter(row => row && typeof row === 'object').map(row => {
    if (source === 'tomtom') {
      return {
        latitude: row.position?.lat, longitude: row.position?.lon,
        city: row.address?.municipality, street: row.address?.streetName, number: row.address?.streetNumber,
        kind: row.type === 'Point Address' ? 'house'
          : row.type === 'Street' || row.type === 'Address Range' ? 'street'
          : row.type === 'Geography' && row.entityType === 'Municipality' ? 'locality' : null,
      };
    }
    return {
      latitude: row.lat, longitude: row.lon, city: row.city ?? row.town ?? row.village,
      street: row.street, number: row.housenumber,
      kind: row.result_type === 'building' && row.rank?.match_type === 'full_match' && row.rank.confidence >= 0.8 ? 'house'
        : ['building', 'street'].includes(row.result_type) ? 'street'
        : ['city', 'suburb', 'village', 'town'].includes(row.result_type) ? 'locality' : null,
    };
  });
}

export function createExternalProvider(source: ExternalSource, credential: string, fetchRequest = fetch): ExternalProvider {
  let nextRequest = 0;
  let quotaUntil = 0;
  let unavailableUntil = 0;
  return async input => {
    if (Date.now() < quotaUntil) return { status: 'quota' };
    if (Date.now() < unavailableUntil) return { status: 'unavailable' };
    const address = externalAddress(input);
    if (!address.city) return { status: 'unmatched' };
    const now = Date.now();
    const start = Math.max(now, nextRequest);
    nextRequest = start + 250;
    if (start > now) await new Promise(resolve => setTimeout(resolve, start - now));
    try {
      const response = await fetchRequest(requestUrl(source, address, credential), {
        signal: AbortSignal.timeout(6000), redirect: 'error',
      });
      if (response.status === 429) {
        const retryAfter = response.headers.get('retry-after');
        const delay = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter ?? '') - Date.now();
        quotaUntil = Date.now() + Math.max(60_000, Number.isFinite(delay) ? delay : 0);
        return { status: 'quota' };
      }
      if (!response.ok) throw new Error('Geocoding request failed');
      return choose(parseCandidates(source, await response.json()), address);
    } catch {
      // Transport errors can contain the request URL, including its key. Never log them.
      unavailableUntil = Date.now() + 60_000;
      return { status: 'unavailable' };
    }
  };
}

export function enabledExternalSources(env = process.env): ExternalSource[] {
  const order = env.GEOCODING_PROVIDER_ORDER?.toLowerCase().split(',').map(value => value.trim()) ?? [];
  return [...new Set(order.filter((value): value is ExternalSource =>
    (value === 'geoapify' && !!env.GEOAPIFY_GEOCODING_KEY?.trim()) ||
    (value === 'tomtom' && !!env.TOMTOM_GEOCODING_KEY?.trim() && env.TOMTOM_GEOCODING_STORAGE_APPROVED === 'true')))];
}

export function externalProviders(env = process.env): [ExternalSource, ExternalProvider][] {
  return enabledExternalSources(env).map(source => [
    source, createExternalProvider(source, (source === 'tomtom' ? env.TOMTOM_GEOCODING_KEY : env.GEOAPIFY_GEOCODING_KEY)!.trim()),
  ]);
}

export function comparisonExternalSources(env = process.env): ExternalSource[] {
  return enabledExternalSources(env).filter(source =>
    source !== 'tomtom' || env.TOMTOM_GEOCODING_COMPARISON_APPROVED === 'true');
}
