import { describe, expect, it } from 'vitest';
import { parseFeed } from '../feed';

const entry = (version: string, notes = '- a') => ({ version, publishedAt: '2026-12-01', notes });
const feed = (releases: unknown[], schemaVersion = 1) => JSON.stringify({ schemaVersion, releases });

describe('parseFeed', () => {
  it('returns null for invalid documents', () => {
    expect(parseFeed('nope')).toBeNull();
    expect(parseFeed(feed([], 2))).toBeNull();
    expect(parseFeed(JSON.stringify({ schemaVersion: 1, releases: 'x' }))).toBeNull();
    expect(parseFeed('null')).toBeNull();
    expect(parseFeed('x'.repeat(200_001))).toBeNull();
  });

  it('accepts a body of exactly 200 000 bytes', () => {
    const base = feed([entry('1.0.0', '')]);
    const pad = ' '.repeat(200_000 - Buffer.byteLength(base));
    expect(parseFeed(base + pad)).toHaveLength(1);
  });

  it('measures the limit in bytes', () => {
    const body = JSON.stringify({ schemaVersion: 1, releases: [], x: 'é'.repeat(100_000) });
    expect(parseFeed(body)).toBeNull();
  });

  it('drops invalid entries but keeps valid neighbours', () => {
    const result = parseFeed(
      feed([entry('1.2.0'), { ...entry('1.x') }, { ...entry('1.1.0'), notes: 5 }, entry('1.0.0')]),
    );
    expect(result?.map((r) => r.version)).toEqual(['1.2.0', '1.0.0']);
  });

  it('drops entries without a string publishedAt', () => {
    const result = parseFeed(feed([{ version: '1.0.0', notes: 'x' }, entry('1.1.0')]));
    expect(result?.map((r) => r.version)).toEqual(['1.1.0']);
  });

  it('drops entries whose publishedAt is not a date', () => {
    const result = parseFeed(feed([{ ...entry('1.0.0'), publishedAt: 'not a date' }, entry('1.1.0')]));
    expect(result?.map((r) => r.version)).toEqual(['1.1.0']);
  });

  it('ignores unknown fields', () => {
    const result = parseFeed(feed([{ ...entry('1.2.0'), requiresFrom: '1.0.0' }]));
    expect(result).toEqual([entry('1.2.0')]);
  });

  it('sorts newest first and caps at 30', () => {
    const releases = Array.from({ length: 35 }, (_, i) => entry(`1.${i}.0`));
    const result = parseFeed(feed(releases));
    expect(result).toHaveLength(30);
    expect(result?.[0].version).toBe('1.34.0');
    expect(result?.[29].version).toBe('1.5.0');
  });

  it('drops notes over 20 000 chars and keeps exactly 20 000', () => {
    const result = parseFeed(feed([entry('1.1.0', 'a'.repeat(20_001)), entry('1.0.0', 'a'.repeat(20_000))]));
    expect(result?.map((r) => r.version)).toEqual(['1.0.0']);
  });
});
