import { StorageService } from './StorageService';
import { LocalStorageService } from './LocalStorageService';

/**
 * Storage Service Factory
 * Returns the configured storage service instance
 *
 * Currently uses LocalStorageService
 * To switch to cloud storage (S3, Cloudinary, etc.),
 * implement the StorageService interface and change this factory
 */

let storageServiceInstance: StorageService | null = null;

export function getStorageService(): StorageService {
  if (!storageServiceInstance) {
    // For now, use local storage
    // Future: Read from env var to switch between providers
    // const provider = process.env.STORAGE_PROVIDER || 'local';
    storageServiceInstance = new LocalStorageService();
  }

  return storageServiceInstance;
}

// Export types
export { StorageService, UploadOptions } from './StorageService';
