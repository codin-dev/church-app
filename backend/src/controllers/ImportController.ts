import { actorOf } from './servantActor';
import { Response } from 'express';
import { MemberImportService } from '../services/MemberImportService';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { Logger } from '../utils/logger';
import * as fs from 'fs';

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

      const filePath = req.file.path;

      try {
        const result = await this.importService.previewImport(filePath);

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
      } finally {
        // Clean up uploaded file
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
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

      const filePath = req.file.path;
      const userId = req.user.id;

      // Get optional selectedRows parameter (array of row numbers to import)
      let selectedRows: number[] | undefined = undefined;
      if (req.body.selectedRows) {
        try {
          selectedRows = JSON.parse(req.body.selectedRows);
          if (!Array.isArray(selectedRows)) {
            selectedRows = undefined;
          }
        } catch (error) {
          logger.warn('Failed to parse selectedRows parameter', { error });
        }
      }

      try {
        const result = await this.importService.executeImport(filePath, userId, selectedRows, actorOf(req));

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
      } finally {
        // Clean up uploaded file
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }
    }
  );
}
