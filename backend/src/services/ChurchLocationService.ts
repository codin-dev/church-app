import { ChurchLocationRepository } from '../repositories/ChurchLocationRepository';
import type { MapCoordinates } from '../types/communityMap';
import { ConflictError } from '../utils/errors';

export class ChurchLocationService {
  private readonly repository = new ChurchLocationRepository();

  preview() {
    return this.repository.read();
  }

  async publicLocation() {
    const { address, locality, pin, needsConfirmation, published } = await this.repository.read();
    return address ? { address, locality, pin: published && !needsConfirmation ? pin : null } : null;
  }

  async confirm(point: MapCoordinates, userId: number, version?: string) {
    if (!await this.repository.confirm(point, userId, version)) {
      throw new ConflictError('Adresa sau poziția s-a schimbat. Redeschide harta și verifică poziția.');
    }
  }

  async setVisibility(version: string, published: boolean) {
    const current = await this.repository.read();
    if (published && (!current.address || !current.pin || current.needsConfirmation)) {
      throw new ConflictError('Configurează adresa și reconfirmă poziția înainte de publicare.');
    }
    if (!await this.repository.setVisibility(version, published)) {
      throw new ConflictError('Adresa sau poziția s-a schimbat. Redeschide harta și verifică poziția.');
    }
  }
}
