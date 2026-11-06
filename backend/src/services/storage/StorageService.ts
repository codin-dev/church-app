/**
 * Storage Service Interface
 * Abstract interface for file storage providers (local, S3, Cloudinary, etc.)
 */

export interface UploadOptions {
  folder: string;
  filename: string;
  mimetype: string;
}

export interface StorageService {
  /**
   * Upload a file to storage
   * @param buffer - File buffer
   * @param options - Upload options (folder, filename, mimetype)
   * @returns Promise<string> - File path or URL
   */
  upload(buffer: Buffer, options: UploadOptions): Promise<string>;

  /**
   * Delete a file from storage
   * @param filePath - Path or URL of file to delete
   * @returns Promise<void>
   */
  delete(filePath: string): Promise<void>;

  /**
   * Get public URL for a file
   * @param filePath - Internal file path
   * @returns string - Public URL or path
   */
  getUrl(filePath: string): string;

  /**
   * Get absolute file system path
   * @param filePath - Relative file path
   * @returns Promise<string> - Absolute file system path
   */
  getFilePath(filePath: string): Promise<string>;

  /**
   * Check if a file exists
   * @param filePath - Path to check
   * @returns Promise<boolean>
   */
  exists(filePath: string): Promise<boolean>;
}
