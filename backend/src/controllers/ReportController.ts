import { Response } from 'express';
import { ReportService } from '../services/ReportService';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthenticatedRequest } from '../types';
import { MemberFilters } from '../repositories/MemberRepository';

export class ReportController {
  private reportService: ReportService;

  constructor() {
    this.reportService = new ReportService();
  }

  generateMemberReport = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const {
        format = 'excel',
        search,
        familyId,
        isRegistered,
        gender,
        minAge,
        maxAge,
        maritalStatus,
        memberMethod,
        memberStatus,
      } = req.query;

      const filters: MemberFilters = {
        search: search as string,
        familyId: familyId ? parseInt(familyId as string) : undefined,
        isRegistered: isRegistered !== undefined ? isRegistered === 'true' : undefined,
        gender: gender as 'M' | 'F' | undefined,
        minAge: minAge ? parseInt(minAge as string) : undefined,
        maxAge: maxAge ? parseInt(maxAge as string) : undefined,
        maritalStatus: maritalStatus as string,
        memberMethod: memberMethod as 'B' | 'T' | undefined,
        memberStatus: memberStatus as any,
      };

      const filePath = await this.reportService.generateMemberReport(
        filters,
        format as 'excel' | 'csv'
      );

      // Send file as download
      const fileName = `raport-membri-${new Date().toISOString().split('T')[0]}.${format === 'excel' ? 'xlsx' : 'csv'}`;
      res.download(filePath, fileName, (err) => {
        if (err) {
          console.error('Error sending file:', err);
        }
        // Clean up file after sending (optional)
        // fs.unlinkSync(filePath);
      });
    }
  );

  generateDemographicsReport = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const report = await this.reportService.generateDemographicsReport();

      res.json({
        success: true,
        data: report,
      });
    }
  );

  generateBirthdayReport = asyncHandler(
    async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      const { month } = req.query;

      if (!month) {
        res.status(400).json({
          success: false,
          message: 'Luna este obligatorie',
        });
        return;
      }

      const filePath = await this.reportService.generateBirthdayReport(
        parseInt(month as string)
      );

      // Send file as download
      const fileName = `raport-aniversari-luna-${month}-${new Date().toISOString().split('T')[0]}.xlsx`;
      res.download(filePath, fileName, (err) => {
        if (err) {
          console.error('Error sending file:', err);
        }
      });
    }
  );

  generateGrowthReport = asyncHandler(
    async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      const { startDate, endDate } = req.query;

      if (!startDate || !endDate) {
        res.status(400).json({
          success: false,
          message: 'Data de început și sfârșit sunt obligatorii',
        });
        return;
      }

      const filePath = await this.reportService.generateGrowthReport(
        startDate as string,
        endDate as string
      );

      // Send file as download
      const fileName = `raport-crestere-${startDate}-to-${endDate}.xlsx`;
      res.download(filePath, fileName, (err) => {
        if (err) {
          console.error('Error sending file:', err);
        }
      });
    }
  );

  generateFamilyStatistics = asyncHandler(
    async (_req: AuthenticatedRequest, res: Response) => {
      const statistics = await this.reportService.generateFamilyStatistics();

      res.json({
        success: true,
        data: statistics,
      });
    }
  );

  generateFamilyReport = asyncHandler(
    async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      const { format = 'excel' } = req.query;

      const filePath = await this.reportService.generateFamilyReport(
        format as 'excel' | 'csv'
      );

      // Send file as download
      const fileName = `raport-familii-${new Date().toISOString().split('T')[0]}.${format === 'excel' ? 'xlsx' : 'csv'}`;
      res.download(filePath, fileName, (err) => {
        if (err) {
          console.error('Error sending file:', err);
        }
      });
    }
  );

  generateImportTemplate = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const { format = 'csv' } = req.query;

      const filePath = await this.reportService.generateImportTemplate(
        format as 'excel' | 'csv'
      );

      // Send file as download
      const fileName = `template-import-membri.${format === 'excel' ? 'xlsx' : 'csv'}`;
      res.download(filePath, fileName, (err) => {
        if (err) {
          console.error('Error sending file:', err);
        }
      });
    }
  );

  generateEnhancedMemberExport = asyncHandler(
    async (req: AuthenticatedRequest, res: Response) => {
      const {
        format = 'csv',
        search,
        familyId,
        isRegistered,
        gender,
        minAge,
        maxAge,
        maritalStatus,
        memberMethod,
        memberStatus,
      } = req.query;

      const filters: MemberFilters = {
        search: search as string,
        familyId: familyId ? parseInt(familyId as string) : undefined,
        isRegistered: isRegistered !== undefined ? isRegistered === 'true' : undefined,
        gender: gender as 'M' | 'F' | undefined,
        minAge: minAge ? parseInt(minAge as string) : undefined,
        maxAge: maxAge ? parseInt(maxAge as string) : undefined,
        maritalStatus: maritalStatus as string,
        memberMethod: memberMethod as 'B' | 'T' | undefined,
        memberStatus: memberStatus as any,
      };

      const filePath = await this.reportService.generateEnhancedMemberExport(
        filters,
        format as 'excel' | 'csv'
      );

      // Send file as download
      const fileName = `membri-export-complet-${new Date().toISOString().split('T')[0]}.${format === 'excel' ? 'xlsx' : 'csv'}`;
      res.download(filePath, fileName, (err) => {
        if (err) {
          console.error('Error sending file:', err);
        }
      });
    }
  );
}
