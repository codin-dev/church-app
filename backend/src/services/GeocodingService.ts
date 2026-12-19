import { resolve } from 'node:path';
import { pool } from '../config/database';
import { GeocodingComparisonRepository } from '../repositories/GeocodingComparisonRepository';
import { GeocodingRepository } from '../repositories/GeocodingRepository';
import { Logger } from '../utils/logger';
import { comparisonExternalSources, externalProviders, type ExternalProvider, type ExternalSource } from './ExternalGeocoders';
import { createGeocoder, type Geocoder } from './GeocodingProvider';
import { HybridGeocoding } from './HybridGeocoding';

const logger = new Logger('Geocoding');

export class GeocodingService {
  private readonly hybrid: HybridGeocoding;
  private readonly automaticAvailable: boolean;
  private readonly comparison: HybridGeocoding;
  private nextCleanup = 0;

  constructor(
    private readonly repository: GeocodingRepository,
    local: Geocoder | null,
    providers: [ExternalSource, ExternalProvider][] = [],
    private readonly comparisons?: GeocodingComparisonRepository,
    comparisonSources: ExternalSource[] = providers.map(([source]) => source),
  ) {
    this.hybrid = new HybridGeocoding(local, providers);
    this.comparison = new HybridGeocoding(local, providers.filter(([source]) => comparisonSources.includes(source)));
    this.automaticAvailable = !!local || providers.length > 0;
  }

  async batch(limit = 100): Promise<void> {
    await this.repository.withWorker(async client => {
      if (this.comparisons && Date.now() >= this.nextCleanup) {
        await this.comparisons.purge(client);
        this.nextCleanup = Date.now() + 60 * 60 * 1000;
      }
      let automaticAvailable = this.automaticAvailable;
      for (let i = 0; i < limit; i++) {
        const comparison = await this.comparisons?.next(client);
        if (comparison) {
          const { ids, sources, city, street, number } = comparison;
          const results = await this.comparison.compare({ city, street, number }, sources);
          await this.comparisons!.finish(client, ids, results);
        }
        const work = automaticAvailable ? await this.repository.next(client) : undefined;
        if (!work && !comparison) return;
        if (!work) continue;
        const { city, street, number, ids, cached } = work;
        const result = await this.hybrid.automatic({ city, street, number }, cached);
        await this.repository.finish(client, ids, result);
        if (result.status === 'retry') {
          logger.warn('Automatic geocoding temporarily unavailable. Automatic work paused.');
          automaticAvailable = false;
        }
      }
    });
  }
}

export function startGeocoding(): void {
  let local: Geocoder | null = null;
  try {
    local = createGeocoder(resolve('geodata/romania.sqlite'));
  } catch {
    logger.warn('Offline address index unavailable.');
  }
  const service = new GeocodingService(
    new GeocodingRepository(pool), local, externalProviders(), new GeocodingComparisonRepository(pool), comparisonExternalSources(),
  );
  const tick = async () => {
    try {
      await service.batch();
    } catch {
      logger.warn('Geocoding batch interrupted. Pending work will resume.');
    }
    setTimeout(tick, 5000).unref();
  };
  setTimeout(tick, 5000).unref();
}
