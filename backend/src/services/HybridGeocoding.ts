import type { Address, Match } from '../types/geocoding';
import type { Geocoder } from './GeocodingProvider';
import type { ExternalProvider, ExternalSource, SourceResult } from './ExternalGeocoders';

export class HybridGeocoding {
  private readonly providers: Map<ExternalSource, ExternalProvider>;

  constructor(private readonly local: Geocoder | null, providers: [ExternalSource, ExternalProvider][]) {
    this.providers = new Map(providers);
  }

  async automatic(address: Address, cached: Extract<Match, { status: 'located' }> | null): Promise<Match> {
    const local = cached ?? await this.local?.(address) ?? { status: 'retry' };
    if (!address.street || !address.number || (local.status === 'located' && local.precision === 'house')) return local;
    for (const [source, provider] of this.providers) {
      const result = await provider(address);
      if (result.status === 'located' && result.precision === 'house') return { ...result, source };
    }
    return local;
  }

  async compare(address: Address, sources: ExternalSource[]): Promise<SourceResult[]> {
    const local = await this.local?.(address);
    const results: SourceResult[] = [{ source: 'local', result: !local || local.status === 'retry' ? { status: 'unavailable' } : local }];
    for (const source of sources) {
      const provider = this.providers.get(source);
      results.push({ source, result: await provider?.(address) ?? { status: 'unavailable' } });
    }
    return results;
  }
}
