import test from 'node:test';
import assert from 'node:assert/strict';
import { exactPoint, formatted, label, type AddressRow } from './quality.ts';

const row: AddressRow = {
  id: 1, full_name: 'Test Person', version: '1:2', category: 'house', job: null,
  address_city: 'Example', address_street: 'Test', address_street_no: '1',
  address_block_no: null, address_stairway: null, address_floor: 0, address_appartment_no: null,
  latitude: 45, longitude: 25,
};

test('only house and confirmed coordinates can initialize a pin', () => {
  for (const category of ['locality', 'street', 'missing', 'unmatched'] as const) {
    assert.equal(exactPoint({ ...row, category }), null);
  }
  for (const category of ['house', 'confirmed'] as const) {
    assert.deepEqual(exactPoint({ ...row, category }), { latitude: 45, longitude: 25 });
  }
  assert.equal(exactPoint({ ...row, longitude: null }), null);
});

test('the address keeps floor zero and distinguishes pending jobs from ambiguity', () => {
  assert.equal(formatted(row), 'Example, Test, nr. 1, et. 0');
  const unmatched = { ...row, category: 'unmatched' } as const;
  assert.notEqual(label({ ...unmatched, job: 'pending' }), label({ ...unmatched, job: 'ambiguous' }));
});
