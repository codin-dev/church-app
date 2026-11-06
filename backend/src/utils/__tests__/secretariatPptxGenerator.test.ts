import { describe, expect, it, vi } from 'vitest';

const { instances } = vi.hoisted(() => ({ instances: [] as any[] }));

vi.mock('pptxgenjs', () => ({
  default: class {
    author = '';
    layout = '';
    texts: string[] = [];
    ShapeType = new Proxy({}, { get: () => 'shape' });
    ChartType = new Proxy({}, { get: () => 'chart' });
    constructor() { instances.push(this); }
    addSlide() {
      return { background: {}, addText: (t: string) => { this.texts.push(t); }, addShape: vi.fn(), addChart: vi.fn(), addTable: vi.fn() };
    }
    writeFile = vi.fn().mockResolvedValue(undefined);
  },
}));
vi.mock('fs/promises', () => ({ mkdir: vi.fn().mockResolvedValue(undefined) }));

import { SecretariatPptxGenerator } from '../secretariatPptxGenerator';

const report = { year: 2026, summary: { totalMembers: 1, totalDependents: 0, totalFamilies: 1 }, genderDistribution: [], events: {} };

async function build(churchName: string) {
  instances.length = 0;
  await new SecretariatPptxGenerator(churchName).generate(report, '/tmp/out');
  return instances[0];
}

describe('SecretariatPptxGenerator', () => {
  it('pptx cover uses the given church name', async () => {
    const pptx = await build('Biserica Exemplu');
    expect(pptx.author).toBe('Biserica Exemplu');
    expect(pptx.texts).toContain('Biserica Exemplu');
  });

  it('falls back to a neutral author and omits the cover line without a name', async () => {
    const pptx = await build('');
    expect(pptx.author).toBe('Portalul bisericii');
    expect(pptx.texts).not.toContain('');
    expect(pptx.texts.join('|')).not.toMatch(/undefined|Penticostal/);
  });
});
