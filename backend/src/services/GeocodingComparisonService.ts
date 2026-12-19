import { withAuditActor } from '../audit/actor';
import { pool } from '../config/database';
import { AddressQualityRepository } from '../repositories/AddressQualityRepository';
import { GeocodingComparisonRepository } from '../repositories/GeocodingComparisonRepository';
import { ConflictError, NotFoundError } from '../utils/errors';
import { comparisonExternalSources, type ExternalSource, type Source } from './ExternalGeocoders';

const PAGE_SIZE = 25;
const changed = () => new ConflictError('Adresa sau pinul s-a schimbat. Verifică din nou poziția.');

export class GeocodingComparisonService {
  private readonly repository = new GeocodingComparisonRepository(pool);
  private readonly addresses = new AddressQualityRepository();

  async preview(ids: number[] | null) {
    const sources = comparisonExternalSources();
    const counts = await this.repository.preview(ids);
    return { ...counts, sources, externalRequests: counts.addresses * sources.length };
  }

  async enqueue(userId: number, ids: number[] | null, preview: {
    members: number; addresses: number; externalRequests: number; sources: ExternalSource[];
  }) {
    const sources = comparisonExternalSources();
    if (preview.externalRequests !== preview.addresses * sources.length || preview.sources.join(',') !== sources.join(',')) {
      throw new ConflictError('Furnizorii disponibili s-au schimbat. Verifică din nou estimarea.');
    }
    return this.repository.enqueue(userId, ids, sources, preview);
  }

  async latest(userId: number) {
    return this.repository.latest(userId);
  }

  async results(userId: number, batchId: string, page: number) {
    const data = await this.repository.results(userId, batchId, page, PAGE_SIZE);
    if (!data) throw new NotFoundError('Comparația nu mai este disponibilă.');
    return { ...data, pageSize: PAGE_SIZE };
  }

  async apply(userId: number, jobId: string, source: Source, version: string) {
    await withAuditActor({ userId, source: 'diagnostics' }, async client => {
      const job = await this.repository.currentResult(client, userId, jobId);
      if (!job) throw changed();
      const current = await this.addresses.lock(client, job.member_id);
      if (!current || current.version !== version || !current.city || current.precision === 'confirmed') throw changed();
      const checked = await this.repository.currentResult(client, userId, jobId);
      const point = checked?.comparison.find(candidate => candidate.source === source)?.result;
      if (point?.status !== 'located' || point.precision !== 'house') throw changed();
      await this.addresses.confirm(client, job.member_id, point.latitude, point.longitude, source);
      await this.repository.markApplied(client, jobId);
    });
  }
}
