import { withAuditActor } from '../audit/actor';
import { AddressQualityRepository } from '../repositories/AddressQualityRepository';
import type { AddressEdit } from '../types/addressQuality';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors';

const PAGE_SIZE = 25;

type Change = { address: AddressEdit } | { latitude: number; longitude: number };

export class AddressQualityService {
  private repository = new AddressQualityRepository();

  async list(search = '', category = 'all', page = 1) {
    const data = await this.repository.list(search.trim(), category, (page - 1) * PAGE_SIZE, PAGE_SIZE);
    return { ...data, pageSize: PAGE_SIZE };
  }

  async save(id: number, userId: number, version: string, change: Change) {
    await withAuditActor({ userId, source: 'diagnostics' }, async client => {
      const current = await this.repository.lock(client, id);
      if (!current) throw new NotFoundError('Persoana nu mai este disponibilă pe hartă.');
      if (current.version !== version) {
        throw new ConflictError('Fișa sau poziția s-a modificat. Reîncarcă lista și verifică din nou.');
      }
      if ('address' in change) {
        await this.repository.edit(client, id, userId, change.address);
      } else {
        if (!current.city) throw new ValidationError('Completează mai întâi localitatea.');
        await this.repository.confirm(client, id, change.latitude, change.longitude);
      }
    });
  }
}
