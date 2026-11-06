import fs from 'fs/promises';
import path from 'path';
import sharp from 'sharp';
import { config } from '../config/env';
import { ValidationError } from '../utils/errors';

export const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const MAX_LOGO_SIZE = 1024;
const ACCEPTED_FORMATS = ['png', 'jpeg', 'webp'];
const MAX_INPUT_PIXELS = 50_000_000;

export const ICON_VARIANTS = ['192', '512', 'maskable-512', '180', '64'] as const;
export type IconVariant = (typeof ICON_VARIANTS)[number];

export function isIconVariant(value: string): value is IconVariant {
  return (ICON_VARIANTS as readonly string[]).includes(value);
}

/** Stores the church logo as a bounded PNG and derives the app icons from it on demand. */
export class ChurchLogoService {
  private readonly file: string;

  constructor(uploadsDir: string = config.upload.directory) {
    this.file = path.join(uploadsDir, 'branding', 'logo.png');
  }

  /** Validates the image by decoding it (never by file name or declared type) and replaces the stored logo atomically. */
  async save(buffer: Buffer): Promise<void> {
    if (buffer.length > MAX_LOGO_BYTES) throw new ValidationError('Imaginea este prea mare. Dimensiunea maximă este 2 MB.');
    let png: Buffer;
    try {
      const image = sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS });
      const { format } = await image.metadata();
      if (!format || !ACCEPTED_FORMATS.includes(format)) throw new Error('unsupported format');
      png = await image
        .rotate()
        .resize(MAX_LOGO_SIZE, MAX_LOGO_SIZE, { fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer();
    } catch {
      throw new ValidationError('Fișierul nu este o imagine validă. Folosiți un fișier PNG, JPG sau WebP.');
    }
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const temporary = `${this.file}.${process.pid}.${Date.now()}.tmp`;
    try {
      await fs.writeFile(temporary, png);
      await fs.rename(temporary, this.file);
    } catch (error) {
      await fs.rm(temporary, { force: true });
      throw error;
    }
  }

  async remove(): Promise<void> {
    await fs.rm(this.file, { force: true });
  }

  /** The stored PNG, or null when no logo was uploaded. */
  async read(): Promise<Buffer | null> {
    try {
      return await fs.readFile(this.file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  /** For documents rendered to PDF; empty without a logo. */
  async readDataUri(): Promise<string> {
    const png = await this.read();
    return png ? `data:image/png;base64,${png.toString('base64')}` : '';
  }

  /** An app icon of the exact size, or null without a logo. The maskable one keeps the logo inside the central 60%. */
  async renderIcon(variant: IconVariant, primaryColor: string): Promise<Buffer | null> {
    const logo = await this.read();
    if (!logo) return null;
    const size = variant === 'maskable-512' ? 512 : Number(variant);
    if (variant === 'maskable-512') {
      const inner = Math.round(size * 0.6);
      const resized = await sharp(logo).resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
      return sharp({ create: { width: size, height: size, channels: 4, background: primaryColor } })
        .composite([{ input: resized, gravity: 'center' }])
        .png()
        .toBuffer();
    }
    const padding = Math.round(size * 0.08);
    const inner = size - padding * 2;
    const resized = await sharp(logo).resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    // The iOS home screen icon must be opaque; the others keep their transparency.
    const background = variant === '180' ? '#ffffff' : { r: 0, g: 0, b: 0, alpha: 0 };
    return sharp({ create: { width: size, height: size, channels: 4, background } })
      .composite([{ input: resized, gravity: 'center' }])
      .png()
      .toBuffer();
  }
}
