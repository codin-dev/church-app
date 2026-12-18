import { StorageService, UploadOptions } from './StorageService';
import fs from 'fs/promises';
import path from 'path';
import { Logger } from '../../utils/logger';

const logger = new Logger('LocalStorageService');

/**
 * Local Filesystem Storage Implementation
 * Stores files in local uploads directory
 */
export class LocalStorageService implements StorageService {
  private baseDir: string;
  private baseUrl: string;

  constructor(baseDir = path.join(process.cwd(), 'uploads')) {
    this.baseDir = path.resolve(baseDir);
    this.baseUrl = '/uploads';
  }

  private resolveFile(filePath: string): string {
    if (filePath.split(/[\\/]/).some(part => !part || part === '.' || part === '..')) {
      throw new Error('Calea fișierului nu este validă.');
    }
    const fullPath = path.resolve(this.baseDir, filePath);
    if (!fullPath.startsWith(this.baseDir + path.sep)) throw new Error('Calea fișierului nu este validă.');
    return fullPath;
  }

  private async checkedPath(filePath: string, create = false): Promise<string> {
    const fullPath = this.resolveFile(filePath);
    if (create) await fs.mkdir(this.baseDir, { recursive: true });
    let current = this.baseDir;
    for (const part of path.relative(this.baseDir, fullPath).split(path.sep)) {
      current = path.join(current, part);
      if (create && current !== fullPath) await fs.mkdir(current, { recursive: true });
      const stat = await fs.lstat(current).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
        return undefined;
      });
      if (stat?.isSymbolicLink()) throw new Error('Calea fișierului nu este validă.');
    }
    return fullPath;
  }

  async upload(buffer: Buffer, options: UploadOptions): Promise<string> {
    const { folder, filename } = options;

    if (/[\\/]/.test(filename)) throw new Error('Numele fișierului nu este valid.');
    const fullPath = await this.checkedPath(`${folder}/${filename}`, true);
    const handle = await fs.open(fullPath, 'wx', 0o600);
    try {
      await handle.writeFile(buffer);
    } catch (error) {
      await fs.unlink(fullPath).catch(() => undefined);
      throw error;
    } finally {
      await handle.close();
    }

    // Return relative path (used in database and for URL generation)
    const relativePath = path.join(folder, filename);

    logger.info('File uploaded', { path: relativePath, size: buffer.length });

    return relativePath;
  }

  async delete(filePath: string): Promise<void> {
    const fullPath = await this.checkedPath(filePath);

    try {
      await fs.unlink(fullPath);
      logger.info('File deleted', { path: filePath });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        logger.warn('File not found for deletion', { path: filePath });
      } else {
        throw error;
      }
    }
  }

  getUrl(filePath: string): string {
    // Return URL path for serving via Express static middleware
    return `${this.baseUrl}/${filePath}`;
  }

  async getFilePath(filePath: string): Promise<string> {
    // Return absolute file system path
    return this.checkedPath(filePath);
  }

  async exists(filePath: string): Promise<boolean> {
    const fullPath = await this.checkedPath(filePath);

    try {
      await fs.access(fullPath);
      return true;
    } catch {
      return false;
    }
  }
}
