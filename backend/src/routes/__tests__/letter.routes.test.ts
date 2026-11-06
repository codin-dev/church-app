import { describe, expect, it, vi } from 'vitest';

vi.mock('../../config/database', () => ({ pool: { query: vi.fn(), connect: vi.fn() } }));

import router from '../letter.routes';

describe('letter routes', () => {
  it('matches /mine before /:id, so a member never reaches the staff lookup', () => {
    const paths = (router as unknown as { stack: { route?: { path: string; methods: Record<string, boolean> } }[] }).stack
      .filter(layer => layer.route?.methods.get)
      .map(layer => layer.route!.path);
    expect(paths.indexOf('/mine')).toBeGreaterThanOrEqual(0);
    expect(paths.indexOf('/mine')).toBeLessThan(paths.indexOf('/:id'));
    expect(paths.indexOf('/mine/:id/pdf')).toBeLessThan(paths.indexOf('/:id/pdf'));
  });

  it('matches the confidential access routes before /:id', () => {
    const paths = (router as unknown as { stack: { route?: { path: string; methods: Record<string, boolean> } }[] }).stack
      .filter(layer => layer.route?.methods.get)
      .map(layer => layer.route!.path);
    for (const path of ['/access', '/confidential-overview', '/shared']) {
      expect(paths.indexOf(path)).toBeGreaterThanOrEqual(0);
      expect(paths.indexOf(path)).toBeLessThan(paths.indexOf('/:id'));
    }
  });
});
