import { actorOf } from './servantActor';
import { Response } from 'express';
import { MemberImportService } from '../services/MemberImportService';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { Logger } from '../utils/logger';

const logger = new Logger('ImportController');

export class ImportController {
  private importService: MemberImportService;

  constructor() {
    this.importService = new MemberImportService();
  }

  /**
   * Preview import - validate CSV and show what will happen
   */
  previewImport = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.file) {
        res.status(400).json({
          success: false,
          message: 'Fișierul CSV lipsește',
        });
        return;
      }

      const csv = req.file.buffer;

      try {
        const result = await this.importService.previewImport(csv);

        res.json({
          success: result.success,
          data: {
            totalRows: result.totalRows,
            created: result.created,
            updated: result.updated,
            skipped: result.skipped,
            errors: result.errors,
            preview: result.preview,
          },
        });
      } catch (error) {
        const err = error as Error;
        logger.error('Preview import failed', err);
        res.status(500).json({
          success: false,
          message: err.message,
        });
      }
    }
  );

  /**
   * Execute import - actually import members
   */
  executeImport = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      if (!req.file) {
        res.status(400).json({
          success: false,
          message: 'Fișierul CSV lipsește',
        });
        return;
      }

      if (!req.user?.id) {
        res.status(401).json({
          success: false,
          message: 'Utilizator neautentificat',
        });
        return;
      }

      const csv = req.file.buffer;
      const userId = req.user.id;

      // An invalid selection must never silently turn into an import of every row.
      let selectedRows: number[] | undefined;
      if (req.body.selectedRows !== undefined) {
        try {
          const selected: unknown = JSON.parse(req.body.selectedRows);
          if (!Array.isArray(selected) || selected.length > 1000 ||
              !selected.every(n => Number.isInteger(n) && n >= 2 && n <= 1001)) {
            throw new Error('Invalid row selection');
          }
          selectedRows = selected;
        } catch {
          res.status(400).json({ success: false, message: 'Selecția rândurilor nu este validă.' });
          return;
        }
      }

      try {
        const result = await this.importService.executeImport(csv, userId, selectedRows, actorOf(req));

        res.json({
          success: result.success,
          data: {
            totalRows: result.totalRows,
            created: result.created,
            updated: result.updated,
            skipped: result.skipped,
            errors: result.errors,
          },
        });

        logger.info('Import executed', {
          userId,
          totalRows: result.totalRows,
          created: result.created,
          updated: result.updated,
          skipped: result.skipped,
          selectedRowsCount: selectedRows?.length,
        });
      } catch (error) {
        const err = error as Error;
        logger.error('Execute import failed', err);
        res.status(500).json({
          success: false,
          message: err.message,
        });
      }
    }
  );
}
