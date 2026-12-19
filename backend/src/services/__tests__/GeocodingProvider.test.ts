import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createGeocoder, type Geocoder } from '../GeocodingProvider';

const folder = mkdtempSync(join(tmpdir(), 'geocoding-'));
const file = join(folder, 'test.sqlite');
const input = { city: 'Exemplu', street: ' Str. Pădurii ', number: '7 A' };
let geocode: Geocoder;

describe('offline address lookup', () => {
  beforeAll(() => {
    const db = new DatabaseSync(file);
    db.exec(`
      CREATE TABLE places (city TEXT, lat REAL, lon REAL);
      CREATE TABLE streets (city TEXT, street TEXT, lat REAL, lon REAL);
      CREATE TABLE houses (city TEXT, street TEXT, number TEXT, lat REAL, lon REAL);
      INSERT INTO places VALUES ('exemplu',45,25), ('test',44,25), ('test',45,26);
      INSERT INTO streets VALUES ('exemplu','padurii',45.01,25.01);
      INSERT INTO houses VALUES ('exemplu','padurii','7a',45.012,25.012),
        ('exemplu','padurii','8',45.013,25.013), ('exemplu','padurii','8',45.014,25.014),
        ('exemplu','padurii','9',91,25), ('test','padurii','7a',44,25);
    `);
    db.close();
    geocode = createGeocoder(file);
  });
  afterAll(() => { rmSync(folder, { recursive: true, force: true }); });

  it('resolves case, accents, street prefixes and spaced house numbers without network access', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    try {
      for (const street of [input.street, 'Strada Pădurii', 'PADURII']) {
        expect(await geocode({ ...input, street })).toEqual({
          status: 'located', precision: 'house', latitude: 45.012, longitude: 25.012,
        });
      }
      expect(fetch).not.toHaveBeenCalled();
    } finally { fetch.mockRestore(); }
  });

  it('keeps street and locality estimates separate from house matches', async () => {
    expect(await geocode({ ...input, number: '7' })).toMatchObject({ precision: 'street', latitude: 45.01 });
    expect(await geocode({ ...input, number: '' })).toMatchObject({ precision: 'street' });
    expect(await geocode({ ...input, street: 'Other' })).toMatchObject({ precision: 'locality', latitude: 45 });
    expect(await geocode({ ...input, street: '' })).toMatchObject({ precision: 'locality' });
  });

  it('leaves repeated locality names and conflicting house coordinates for review', async () => {
    expect(await geocode({ ...input, city: 'Test' })).toEqual({ status: 'ambiguous' });
    expect(await geocode({ ...input, number: '8' })).toEqual({ status: 'ambiguous' });
  });

  it('leaves unknown localities and invalid coordinates off the map', async () => {
    expect(await geocode({ ...input, city: 'Unknown' })).toEqual({ status: 'unmatched' });
    expect(await geocode({ ...input, number: '9' })).toEqual({ status: 'failed' });
  });
});
