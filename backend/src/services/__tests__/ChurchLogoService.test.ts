import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChurchLogoService, MAX_LOGO_BYTES } from '../ChurchLogoService';

let dir: string;
let service: ChurchLogoService;

const png = (width: number, height: number, color = '#ff0000') =>
  sharp({ create: { width, height, channels: 4, background: color } }).png().toBuffer();

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'logo-test-'));
  service = new ChurchLogoService(dir);
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('ChurchLogoService', () => {
  it('stores a resized PNG', async () => {
    await service.save(await png(3000, 1500));
    const stored = await service.read();
    const meta = await sharp(stored!).metadata();
    expect(meta.format).toBe('png');
    expect(Math.max(meta.width!, meta.height!)).toBe(1024);
    expect(await service.readDataUri()).toMatch(/^data:image\/png;base64,/);
  });

  it('reads an empty data uri without a logo', async () => {
    expect(await service.readDataUri()).toBe('');
    expect(await service.read()).toBeNull();
  });

  it('rejects a non-image and an SVG logo, keeping the old one', async () => {
    await service.save(await png(100, 100));
    const before = await service.read();
    await expect(service.save(Buffer.from('this is not an image'))).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.save(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>1</script></svg>')))
      .rejects.toMatchObject({ statusCode: 400 });
    expect((await service.read())!.equals(before!)).toBe(true);
    expect((await fs.readdir(path.join(dir, 'branding')))).toEqual(['logo.png']);
  });

  it('rejects a logo over 2 MB', async () => {
    await expect(service.save(Buffer.alloc(MAX_LOGO_BYTES + 1))).rejects.toThrow(/prea mare/);
  });

  it('removes the logo', async () => {
    await service.save(await png(50, 50));
    await service.remove();
    expect(await service.read()).toBeNull();
  });

  it('renders icon variants with the exact size', async () => {
    await service.save(await png(400, 200));
    for (const [variant, size] of [['192', 192], ['512', 512], ['maskable-512', 512], ['180', 180], ['64', 64]] as const) {
      const meta = await sharp((await service.renderIcon(variant, '#334155'))!).metadata();
      expect([meta.width, meta.height]).toEqual([size, size]);
    }
  });

  it('keeps the maskable logo in the central 60% on the primary color', async () => {
    await service.save(await png(400, 400, '#ff0000'));
    const icon = (await service.renderIcon('maskable-512', '#334155'))!;
    const { data, info } = await sharp(icon).raw().toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number) => Array.from(data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3));
    expect(pixel(5, 5)).toEqual([0x33, 0x41, 0x55]);       // corner: primary color
    expect(pixel(256, 256)).toEqual([255, 0, 0]);          // center: logo
    expect(pixel(256 - 140, 256)).toEqual([255, 0, 0]);    // inside 60% (half = 153)
    expect(pixel(256 - 160, 256)).toEqual([0x33, 0x41, 0x55]); // outside 60%
  });

  it('has no icon without a logo', async () => {
    expect(await service.renderIcon('192', '#334155')).toBeNull();
  });
});
