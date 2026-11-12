import { promises as fs } from 'fs';
import { Response } from 'express';
import { Logger } from './logger';

const logger = new Logger('sendThenDelete');

/**
 * Sends a generated report as a download and deletes it from the server afterwards, whether or not the
 * download finished: a report holds members' data and must not pile up in uploads/exports (or in backups).
 */
export function sendThenDelete(res: Response, filePath: string, fileName: string): void {
  res.download(filePath, fileName, error => {
    if (error) logger.error('Error sending report file', error);
    fs.unlink(filePath).catch(unlinkError => logger.error('Error deleting report file', unlinkError as Error));
  });
}
