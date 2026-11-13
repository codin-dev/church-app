import ExcelJS from 'exceljs';
import { createObjectCsvWriter } from 'csv-writer';
import path from 'path';
import fs from 'fs/promises';
import { Logger } from './logger';
import { neutralizeRecords } from './csvCell';

const logger = new Logger('ExportUtils');

export interface ExportColumn {
  header: string;
  key: string;
  width?: number;
}

export class ExportUtils {
  async exportToExcel(
    data: Record<string, unknown>[],
    columns: ExportColumn[],
    fileName: string
  ): Promise<string> {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Date');

    worksheet.columns = columns.map(col => ({
      header: col.header,
      key: col.key,
      width: col.width || 15,
    }));

    worksheet.getRow(1).font = { bold: true };
    worksheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE0E0E0' },
    };

    data.forEach(row => {
      worksheet.addRow(row);
    });

    worksheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: columns.length },
    };

    const exportsDir = path.join(process.cwd(), 'uploads', 'exports');
    await fs.mkdir(exportsDir, { recursive: true });

    const filePath = path.join(exportsDir, `${fileName}.xlsx`);
    await workbook.xlsx.writeFile(filePath);

    logger.info('Excel file exported', { filePath, rows: data.length });

    return filePath;
  }

  async exportToCSV(
    data: Record<string, unknown>[],
    columns: ExportColumn[],
    fileName: string
  ): Promise<string> {
    const exportsDir = path.join(process.cwd(), 'uploads', 'exports');
    await fs.mkdir(exportsDir, { recursive: true });

    const filePath = path.join(exportsDir, `${fileName}.csv`);

    const csvWriter = createObjectCsvWriter({
      path: filePath,
      header: columns.map(col => ({ id: col.key, title: col.header })),
    });

    // Member-typed text must not open as a formula in a spreadsheet; csv-writer does the quoting
    await csvWriter.writeRecords(neutralizeRecords(data));

    logger.info('CSV file exported', { filePath, rows: data.length });

    return filePath;
  }

  formatDateForExport(date: Date | string | null): string {
    if (!date) return '';
    const d = new Date(date);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}.${month}.${year}`;
  }

  calculateAge(birthDate: Date | string): number {
    const today = new Date();
    const birth = new Date(birthDate);
    let age = today.getFullYear() - birth.getFullYear();
    const monthDiff = today.getMonth() - birth.getMonth();

    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
      age--;
    }

    return age;
  }
}

export const exportUtils = new ExportUtils();
