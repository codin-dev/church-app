import { Response } from 'express';
import { SecretariatReportService } from '../services/SecretariatReportService';
import { AuthenticatedRequest } from '../types';
import * as fs from 'fs';

export class SecretariatReportController {
  private service: SecretariatReportService;

  constructor() {
    this.service = new SecretariatReportService();
  }

  async listReports(req: AuthenticatedRequest, res: Response): Promise<Response> {
    try {
      const { year } = req.query;
      const reports = await this.service.listReports(
        year ? parseInt(year as string) : undefined
      );
      return res.json({ success: true, data: reports });
    } catch (error) {
      console.error('Error listing secretariat reports:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to list reports',
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  async getReport(req: AuthenticatedRequest, res: Response): Promise<Response> {
    try {
      const { id } = req.params;
      const report = await this.service.getReport(parseInt(id));

      if (!report) {
        return res.status(404).json({ success: false, message: 'Report not found' });
      }

      return res.json({ success: true, data: report });
    } catch (error) {
      console.error('Error fetching secretariat report:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to fetch report',
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  async generateReport(req: AuthenticatedRequest, res: Response): Promise<Response> {
    try {
      const { year } = req.body;
      if (!year || typeof year !== 'number') {
        return res.status(400).json({ success: false, message: 'Year is required' });
      }

      const userId = req.user!.id;
      const report = await this.service.generateReport(year, userId);

      return res.status(201).json({
        success: true,
        data: report,
        message: 'Report generated successfully',
      });
    } catch (error) {
      console.error('Error generating secretariat report:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to generate report',
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  async downloadPptx(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const { id } = req.params;
      const { filePath, fileName } = await this.service.getPptxFilePath(parseInt(id));

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);

      const stream = fs.createReadStream(filePath);
      stream.pipe(res);
    } catch (error) {
      console.error('Error downloading PPTX:', error);
      const statusCode = error instanceof Error && error.message.includes('not found') ? 404 : 500;
      res.status(statusCode).json({
        success: false,
        message: 'Failed to download PPTX',
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  async deleteReport(req: AuthenticatedRequest, res: Response): Promise<Response> {
    try {
      const { id } = req.params;
      await this.service.deleteReport(parseInt(id));
      return res.json({ success: true, message: 'Report deleted successfully' });
    } catch (error) {
      console.error('Error deleting secretariat report:', error);
      const statusCode = error instanceof Error && error.message === 'Report not found' ? 404 : 500;
      return res.status(statusCode).json({
        success: false,
        message: 'Failed to delete report',
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }
}
