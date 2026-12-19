import { DatabaseSync } from 'node:sqlite';
import type { Address, Match } from '../types/geocoding';

export type Geocoder = (address: Address) => Promise<Match>;

// Keep normalization aligned with scripts/build-geocoding-index.py.
function key(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim().replace(/\s+/g, ' ');
}

/** The index contains only public map features. Member data lives in PostgreSQL. */
export function createGeocoder(path: string): Geocoder {
  const db = new DatabaseSync(path, { readOnly: true });
  const places = db.prepare('SELECT lat, lon FROM places WHERE city = ? LIMIT 2');
  const streets = db.prepare('SELECT lat, lon FROM streets WHERE city = ? AND street = ?');
  const houses = db.prepare(
    'SELECT DISTINCT lat, lon FROM houses WHERE city = ? AND street = ? AND number = ? LIMIT 2',
  );

  return async input => {
    const city = key(input.city);
    const street = key(input.street).replace(/^(strada|str\.?)\s+/, '');
    const number = key(input.number).replace(/ /g, '');
    try {
      const localities = places.all(city);
      // The directory has no county field. Never choose between homonymous places.
      if (localities.length > 1) return { status: 'ambiguous' };
      if (localities.length === 0) return { status: 'unmatched' };

      if (street && number) {
        const matches = houses.all(city, street, number);
        if (matches.length > 1) return { status: 'ambiguous' };
        if (matches.length === 1) return point(matches[0], 'house');
      }
      if (street) {
        const estimate = streets.get(city, street);
        if (estimate) return point(estimate, 'street');
      }
      return point(localities[0], 'locality');
    } catch {
      return { status: 'retry' };
    }
  };
}

function point(row: Record<string, unknown>, precision: 'house' | 'street' | 'locality'): Match {
  const { lat, lon } = row;
  if (typeof lat !== 'number' || typeof lon !== 'number' ||
      !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return { status: 'failed' };
  }
  return { status: 'located', latitude: lat, longitude: lon, precision };
}
