import * as path from 'path';
import * as fs from 'fs/promises';
import { SecretariatReportRepository, SecretariatReport, SecretariatReportListItem } from '../repositories/SecretariatReportRepository';
import { SecretariatPptxGenerator } from '../utils/secretariatPptxGenerator';
import { SettingsService } from './SettingsService';

const UPLOADS_DIR = path.join(process.cwd(), 'uploads', 'secretariat-reports');

export class SecretariatReportService {
  private repository: SecretariatReportRepository;

  constructor() {
    this.repository = new SecretariatReportRepository();
  }

  async listReports(year?: number): Promise<SecretariatReportListItem[]> {
    return this.repository.findAll(year);
  }

  async getReport(id: number): Promise<SecretariatReport | null> {
    return this.repository.findById(id);
  }

  async generateReport(year: number, userId: number): Promise<SecretariatReport> {
    const [
      totalMembers,
      totalDependents,
      totalFamilies,
      memberAgeDistribution,
      dependentAgeDistribution,
      genderDistribution,
      newMembers,
      membersLeft,
      events,
    ] = await Promise.all([
      this.repository.countActiveMembers(),
      this.repository.countDependents(year),
      this.repository.countFamilies(),
      this.repository.getMemberAgeDistribution(year),
      this.repository.getDependentAgeDistribution(year),
      this.repository.getGenderDistribution(),
      this.repository.getNewMembers(year),
      this.repository.getMembersLeft(year),
      this.repository.getEventsByYear(year),
    ]);

    const reportData = {
      year,
      generatedAt: new Date().toISOString(),
      summary: { totalMembers, totalDependents, totalFamilies },
      memberAgeDistribution,
      dependentAgeDistribution,
      genderDistribution,
      newMembers,
      membersLeft,
      events,
    };

    const generator = new SecretariatPptxGenerator((await new SettingsService().getChurchIdentity()).name);
    const pptxFullPath = await generator.generate(reportData, UPLOADS_DIR);
    const pptxRelativePath = path.relative(path.join(process.cwd(), 'uploads'), pptxFullPath);

    const report = await this.repository.create({
      year,
      report_data: reportData,
      pptx_file_path: pptxRelativePath,
      generated_by: userId,
    });

    return report;
  }

  async getPptxFilePath(id: number): Promise<{ filePath: string; fileName: string }> {
    const report = await this.repository.findById(id);
    if (!report) {
      throw new Error('Report not found');
    }
    if (!report.pptx_file_path) {
      throw new Error('PPTX file not available');
    }

    const fullPath = path.join(process.cwd(), 'uploads', report.pptx_file_path);
    const fileName = path.basename(report.pptx_file_path);

    try {
      await fs.access(fullPath);
    } catch {
      throw new Error('PPTX file not found on disk');
    }

    return { filePath: fullPath, fileName };
  }

  async deleteReport(id: number): Promise<void> {
    const report = await this.repository.findById(id);
    if (!report) {
      throw new Error('Report not found');
    }

    if (report.pptx_file_path) {
      const fullPath = path.join(process.cwd(), 'uploads', report.pptx_file_path);
      try {
        await fs.unlink(fullPath);
      } catch {
        // File may already be deleted, continue
      }
    }

    await this.repository.delete(id);
  }
}
