import { describe, expect, it } from 'vitest';
import { parseTagIds } from '../parseTagIds';

describe('parseTagIds', () => {
  it('reads a comma-separated list of ids, without repeats', () => {
    expect(parseTagIds('1,2,2')).toEqual([1, 2]);
  });

  it('ignores anything that is not a positive whole number', () => {
    expect(parseTagIds('abc,1;DROP,-3,0,4.5')).toBeUndefined();
    expect(parseTagIds('abc,7')).toEqual([7]);
  });

  it('ignores ids above what the database can hold', () => {
    expect(parseTagIds('2147483647,2147483648,9999999999')).toEqual([2147483647]);
  });

  it('means no filter when the parameter is missing or empty', () => {
    expect(parseTagIds(undefined)).toBeUndefined();
    expect(parseTagIds('')).toBeUndefined();
    expect(parseTagIds(['1', '2'])).toBeUndefined();
  });
});
