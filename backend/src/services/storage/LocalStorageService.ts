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

  constructor() {
    this.baseDir = path.join(process.cwd(), 'uploads');
    this.baseUrl = '/uploads';
  }

  async upload(buffer: Buffer, options: UploadOptions): Promise<string> {
    const { folder, filename } = options;

    // Create full directory path
    const fullDir = path.join(this.baseDir, folder);
    await fs.mkdir(fullDir, { recursive: true });

    // Create full file path
    const fullPath = path.join(fullDir, filename);

    // Write file
    await fs.writeFile(fullPath, buffer);

    // Return relative path (used in database and for URL generation)
    const relativePath = path.join(folder, filename);

    logger.info('File uploaded', { path: relativePath, size: buffer.length });

    return relativePath;
  }

  async delete(filePath: string): Promise<void> {
    const fullPath = path.join(this.baseDir, filePath);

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
    return path.join(this.baseDir, filePath);
  }

  async exists(filePath: string): Promise<boolean> {
    const fullPath = path.join(this.baseDir, filePath);

    try {
      await fs.access(fullPath);
      return true;
    } catch {
      return false;
    }
  }
}
