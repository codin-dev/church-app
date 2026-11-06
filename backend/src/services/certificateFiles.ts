import type { Certificate, CertificateRequest } from '../repositories/CertificateRepository';
import { NotFoundError } from '../utils/errors';
import { Logger } from '../utils/logger';
import path from 'path';
import fs from 'fs/promises';
import * as fsSync from 'fs';

/** Certificate and request PDFs on disk (uploads/certificates): streaming and deletion. */

const logger = new Logger('certificateFiles');

export async function deleteUploadedCertificateFile(filePath: string | null | undefined): Promise<void> {
  if (!filePath) return;

  const uploadsDirectory = path.resolve(process.cwd(), 'uploads', 'certificates');
  const resolvedFilePath = path.resolve(process.cwd(), filePath.replace(/^\//, ''));

  if (!resolvedFilePath.startsWith(`${uploadsDirectory}${path.sep}`)) {
    logger.warn('Skipped deletion of an invalid certificate file path', { filePath });
    return;
  }

  try {
    await fs.unlink(resolvedFilePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      logger.warn('Failed to delete certificate file', { filePath, error });
    }
  }
}

export function streamCertificateFile(certificate: Certificate): fsSync.ReadStream {
  // Get absolute path to the certificate file
  // Remove leading slash and /uploads prefix from web path
  const relativePath = certificate.file_path.replace(/^\/uploads\//, '');
  const filePath = path.join(process.cwd(), 'uploads', relativePath);

  // Check if file exists synchronously
  if (!fsSync.existsSync(filePath)) {
    logger.error('Certificate file not found');
    throw new NotFoundError('Fișierul adeverinței nu a fost găsit pe server');
  }

  // Create read stream
  return fsSync.createReadStream(filePath);
}

export function streamRequestFile(request: CertificateRequest): fsSync.ReadStream {
  if (!request.request_file_path) {
    throw new NotFoundError('Cererea nu are un fișier PDF asociat');
  }

  // Get absolute path to the request file
  // Remove leading slash and /uploads prefix from web path
  const relativePath = request.request_file_path.replace(/^\/uploads\//, '');
  const filePath = path.join(process.cwd(), 'uploads', relativePath);

  // Check if file exists synchronously
  if (!fsSync.existsSync(filePath)) {
    logger.error('Request file not found');
    throw new NotFoundError('Fișierul cererii nu a fost găsit pe server');
  }

  // Create read stream
  return fsSync.createReadStream(filePath);
}
