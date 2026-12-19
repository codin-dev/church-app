import { AddressQualityRepository } from '../repositories/AddressQualityRepository';
import { CommunityMapRepository } from '../repositories/CommunityMapRepository';
import { groupLocations, type Resident } from './households';
import { DENSITY_SCALE, type CommunityMapFilters, type DensityCell } from '../types/communityMap';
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

  private async locations(filters: CommunityMapFilters, selectedId?: number, cell?: DensityCell) {
    const rows = await this.repository.directory(filters, selectedId, cell);
    const isPrecise = (row: { precision_level: string | null }) =>
      row.precision_level === 'confirmed' || row.precision_level === 'house';
    // Establish the household and pin identity before filtering. A filtered-out resident
    // can still disambiguate incomplete addresses, or be the stable ID of a shared pin.
    const allPoints = groupLocations<Resident & { full_name: string; matches: boolean }>(rows.filter(isPrecise));
    const points = allPoints.map(point => ({
      ...point,
      units: point.units.map(unit => ({
        ...unit, residents: unit.residents.filter(resident => resident.matches),
      })).filter(unit => unit.residents.length > 0),
    })).filter(point => point.units.length > 0);
    return { points, rows, unplaced: rows.filter(row => row.matches && !isPrecise(row)).length };
  }

  async points(filters: CommunityMapFilters = {}) {
    const { points, rows, unplaced } = await this.locations(filters);
    const cities = new Map<string, string>();
    for (const row of rows) {
      const city: string | undefined = row.address_city?.trim();
      if (city && !cities.has(city.toLowerCase())) cities.set(city.toLowerCase(), city);
    }
    return {
      unplaced,
      options: {
        localities: [...cities.values()].sort((a, b) => a.localeCompare(b, 'ro')),
        tags: await this.repository.tagOptions(),
      },
      points: points.map(({ id, latitude, longitude, units }) => ({
        id, latitude, longitude, households: units.length,
        people: units.reduce((total, unit) => total + unit.residents.length, 0),
        uncertain: units.filter(unit => unit.uncertain).length,
      })),
    };
  }

  async occupants(id: number, filters: CommunityMapFilters = {}) {
    const { points } = await this.locations(filters, id);
    const point = points.find(item => item.id === id);
    if (!point) throw new NotFoundError('Poziția nu mai este disponibilă.');
    return {
      ...point,
      units: point.units.map(unit => ({
        ...unit,
        residents: unit.residents.map(({ matches: _matches, ...resident }) => resident),
      })),
    };
  }

  async densityAddresses(cell: DensityCell, filters: CommunityMapFilters) {
    const { points } = await this.locations(filters, undefined, cell);
    return points.filter(point =>
      Math.floor(point.longitude * DENSITY_SCALE) === cell.x && Math.floor(point.latitude * DENSITY_SCALE) === cell.y
    ).flatMap(point => point.units.map(unit => ({
      uncertain: unit.uncertain,
      residents: unit.residents.map(({ matches: _matches, latitude: _latitude, longitude: _longitude, ...resident }) => resident),
    })));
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
