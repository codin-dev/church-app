import { AddressQualityRepository } from '../repositories/AddressQualityRepository';
import { CommunityMapRepository } from '../repositories/CommunityMapRepository';
import { groupLocations, type Resident } from './households';
import { NotFoundError } from '../utils/errors';

const MINIMUM_ADDRESSES = 5;

export class CommunityMapService {
  private readonly repository = new CommunityMapRepository();

  private readonly addresses = new AddressQualityRepository();

  async overview() {
    const cells = await this.repository.cells(MINIMUM_ADDRESSES);
    return {
      cellSizeDegrees: 0.02,
      cells: cells.map(({ x, y, count }) => ({ x, y, count })),
      visibleCount: cells.reduce((sum, cell) => sum + cell.count, 0),
    };
  }

  private async locations(selectedId?: number) {
    const rows = await this.repository.directory(selectedId);
    const mapped = rows.filter(row => row.precision_level === 'confirmed' || row.precision_level === 'house');
    return { points: groupLocations<Resident & { full_name: string; precision_level: string }>(mapped),
      unplaced: rows.length - mapped.length };
  }

  async points() {
    const { points, unplaced } = await this.locations();
    return {
      unplaced,
      points: points.map(({ id, latitude, longitude, units }) => ({
        id, latitude, longitude, households: units.length,
        people: units.reduce((total, unit) => total + unit.residents.length, 0),
        uncertain: units.filter(unit => unit.uncertain).length,
      })),
    };
  }

  async occupants(id: number) {
    const { points } = await this.locations(id);
    const point = points.find(item => item.id === id);
    if (!point) throw new NotFoundError('Poziția nu mai este disponibilă.');
    return point;
  }

  pins() {
    return this.repository.pins();
  }

  search(name: string) {
    return this.repository.search(name);
  }

  async details(id: number) {
    const member = await this.addresses.find(id);
    if (!member) throw new NotFoundError('Persoana nu a fost găsită pe hartă.');
    return member;
  }
}
