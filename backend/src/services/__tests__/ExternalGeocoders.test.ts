import { describe, expect, it, vi } from 'vitest';
import { comparisonExternalSources, createExternalProvider, enabledExternalSources } from '../ExternalGeocoders';
import { HybridGeocoding } from '../HybridGeocoding';

const address = { city: 'Oraș Fictiv', street: 'Strada Exemplului', number: '7' };
const house = { status: 'located', precision: 'house', latitude: 45.1, longitude: 25.2 } as const;

describe('external address providers', () => {
  it('uses the local house match without calling external providers, then uses configured order for a coarse match', async () => {
    const local = vi.fn().mockResolvedValueOnce(house).mockResolvedValue({ ...house, precision: 'street' });
    const first = vi.fn().mockResolvedValue({ status: 'unavailable' });
    const second = vi.fn().mockResolvedValue(house);
    const hybrid = new HybridGeocoding(local, [['geoapify', first], ['tomtom', second]]);
    expect(await hybrid.automatic(address, null)).toEqual(house);
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    expect(await hybrid.automatic(address, null)).toEqual({ ...house, source: 'tomtom' });
    expect(first).toHaveBeenCalledBefore(second);
    expect(await new HybridGeocoding(local, []).automatic(address, null)).toMatchObject({ precision: 'street' });
  });

  it('maps exact Geoapify results and sends only the locality, street and street number', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      results: [{ city: 'Oraș Fictiv', street: 'Strada Exemplului', housenumber: '7',
        result_type: 'building', rank: { match_type: 'full_match', confidence: 0.95 }, lat: 45.1, lon: 25.2 }],
    }));
    const provider = createExternalProvider('geoapify', 'example', fetch);
    const input = {
      ...address, street: 'Strada Exemplului ap. 88', number: '7/88', fullName: 'Fictitious Name', apartment: '88',
    };
    expect(await provider(input)).toEqual(house);
    const url = new URL(String(fetch.mock.calls[0][0]));
    expect(url.searchParams.get('street')).toBe(address.street);
    expect(url.searchParams.get('city')).toBe(address.city);
    expect(url.searchParams.get('housenumber')).toBe('7');
    expect(url.searchParams.get('filter')).toBe('countrycode:ro');
    expect(url.href).not.toContain('88');
    expect(url.href).not.toContain('Name');
  });

  it('maps precise TomTom address points and refuses to mark a different number as exact', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
      results: [{ type: 'Point Address', address: { municipality: 'Oraș Fictiv', streetName: 'Strada Exemplului', streetNumber: '8' },
        position: { lat: 45.1, lon: 25.2 } }],
    }));
    const provider = createExternalProvider('tomtom', 'example', fetch);
    expect(await provider(address)).toMatchObject({ precision: 'street' });
    expect(new URL(String(fetch.mock.calls[0][0])).searchParams.get('countrySet')).toBe('RO');
  });

  it('distinguishes quota and provider outage and avoids sending more requests during cooldown', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockRejectedValueOnce(new TypeError('Network unavailable'));
    const quota = createExternalProvider('tomtom', 'example', fetch);
    const outage = createExternalProvider('geoapify', 'example', fetch);
    expect(await quota(address)).toEqual({ status: 'quota' });
    expect(await quota(address)).toEqual({ status: 'quota' });
    expect(await outage(address)).toEqual({ status: 'unavailable' });
    expect(await outage(address)).toEqual({ status: 'unavailable' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('requires explicit provider and TomTom storage and comparison opt-ins', () => {
    const env = {
      GEOCODING_PROVIDER_ORDER: ' disabled, GEOAPIFY, tomtom, geoapify ',
      GEOAPIFY_GEOCODING_KEY: 'example',
      TOMTOM_GEOCODING_KEY: 'example',
    };
    expect(enabledExternalSources(env)).toEqual(['geoapify']);
    const stored = { ...env, TOMTOM_GEOCODING_STORAGE_APPROVED: 'true' };
    expect(enabledExternalSources(stored)).toEqual(['geoapify', 'tomtom']);
    expect(comparisonExternalSources(stored)).toEqual(['geoapify']);
    expect(comparisonExternalSources({ ...stored, TOMTOM_GEOCODING_COMPARISON_APPROVED: 'true' })).toEqual(['geoapify', 'tomtom']);
  });
});
