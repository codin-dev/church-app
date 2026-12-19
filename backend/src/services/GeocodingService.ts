import { resolve } from 'node:path';
import { pool } from '../config/database';
import { GeocodingRepository } from '../repositories/GeocodingRepository';
import { Logger } from '../utils/logger';
import { createGeocoder, type Geocoder } from './GeocodingProvider';

const logger = new Logger('Geocoding');

export class GeocodingService {
  constructor(
    private readonly repository: GeocodingRepository,
    private readonly geocode: Geocoder,
  ) {}

  async batch(limit = 100): Promise<void> {
    await this.repository.withWorker(async client => {
      for (let i = 0; i < limit; i++) {
        const work = await this.repository.next(client);
        if (!work) return;
        const { city, street, number, ids } = work;
        const result = work.cached ?? await this.geocode({ city, street, number });
        await this.repository.finish(client, ids, result);
        if (result.status === 'retry') {
          logger.warn('Geocoding temporarily unavailable. Batch paused.');
          return;
        }
      }
    });
  }
}

export function startGeocoding(): void {
  let service: GeocodingService;
  try {
    service = new GeocodingService(new GeocodingRepository(pool), createGeocoder(resolve('geodata/romania.sqlite')));
  } catch {
    logger.warn('Offline address index unavailable. Geocoding jobs remain queued.');
    return;
  }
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
