import { describe, expect, it, vi } from 'vitest';

vi.mock('puppeteer', () => ({ default: { launch: vi.fn() } }));

import { EXTERNAL_RESOURCE_TIMEOUT_MS, PDFGenerator } from '../pdfGenerator';

function makeGenerator(page: { setContent: unknown; pdf: unknown; close: unknown }) {
  const generator = new PDFGenerator();
  const internals = generator as unknown as { browser: unknown; templateCache: Map<string, string> };
  internals.browser = { newPage: vi.fn(async () => page) };
  internals.templateCache.set('t', '<p>{{name}}</p>');
  return generator;
}

describe('PDFGenerator.generateFromTemplate', () => {
  it('caps the wait for external resources and prints anyway on a timeout', async () => {
    const timeout = Object.assign(new Error('timeout'), { name: 'TimeoutError' });
    const page = { setContent: vi.fn(async () => { throw timeout; }), pdf: vi.fn(async () => undefined), close: vi.fn(async () => undefined) };

    await expect(makeGenerator(page).generateFromTemplate('t', { name: 'x' }, '/tmp/out.pdf')).resolves.toBe('/tmp/out.pdf');

    expect(page.setContent).toHaveBeenCalledWith('<p>x</p>', { waitUntil: 'load', timeout: EXTERNAL_RESOURCE_TIMEOUT_MS });
    expect(page.pdf).toHaveBeenCalledOnce();
    expect(page.close).toHaveBeenCalledOnce();
  });

  it('closes the page when printing fails', async () => {
    const page = { setContent: vi.fn(async () => undefined), pdf: vi.fn(async () => { throw new Error('boom'); }), close: vi.fn(async () => undefined) };

    await expect(makeGenerator(page).generateFromTemplate('t', {}, '/tmp/out.pdf')).rejects.toThrow('boom');
    expect(page.close).toHaveBeenCalledOnce();
  });

  it('does not swallow other loading errors', async () => {
    const page = { setContent: vi.fn(async () => { throw new Error('crashed'); }), pdf: vi.fn(), close: vi.fn(async () => undefined) };

    await expect(makeGenerator(page).generateFromTemplate('t', {}, '/tmp/out.pdf')).rejects.toThrow('crashed');
    expect(page.pdf).not.toHaveBeenCalled();
    expect(page.close).toHaveBeenCalledOnce();
  });
});
