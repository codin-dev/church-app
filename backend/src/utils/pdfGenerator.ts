import puppeteer, { Browser } from 'puppeteer';
import handlebars from 'handlebars';
import fs from 'fs/promises';
import path from 'path';
import { Logger } from './logger';

const logger = new Logger('PDFGenerator');

/** Upper bound for waiting on external resources (fonts, logo) before the PDF is printed anyway. */
export const EXTERNAL_RESOURCE_TIMEOUT_MS = 8000;

export class PDFGenerator {
  private browser: Browser | null = null;
  private templateCache: Map<string, string> = new Map();

  async initialize(): Promise<void> {
    if (!this.browser) {
      this.browser = await puppeteer.launch({
        headless: true,
        executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/chromium-browser',
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu'
        ],
      });
      logger.info('Puppeteer browser initialized');

      // Preload all templates
      await this.preloadTemplates();
    }
  }

  private async preloadTemplates(): Promise<void> {
    const templates = [
      'certificates/certificate',
      'letters/letter',
      'requests/request',
      'meeting_minutes/meeting_minute',
      'member_sheet',
      'registry_year',
    ];

    const isDocker = await fs.access('/app/src/templates').then(() => true).catch(() => false);

    for (const templateName of templates) {
      try {
        const templatePath = isDocker
          ? path.join('/app/src/templates', `${templateName}.html`)
          : path.join(__dirname, '../templates', `${templateName}.html`);

        const templateContent = await fs.readFile(templatePath, 'utf-8');
        this.templateCache.set(templateName, templateContent);
        logger.info('Template preloaded', { templateName });
      } catch (error) {
        logger.warn('Failed to preload template', { templateName, error });
      }
    }
  }

  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      logger.info('Puppeteer browser closed');
    }
  }

  async generateFromTemplate(
    templateName: string,
    data: Record<string, unknown>,
    outputPath: string,
    options: { verticalMargin?: string; landscape?: boolean } = {}
  ): Promise<string> {
    await this.initialize();

    // Try to get template from cache first
    let templateContent = this.templateCache.get(templateName);

    if (!templateContent) {
      // Template not in cache, load it now
      logger.warn('Template not in cache, loading on demand', { templateName });

      const isDocker = await fs.access('/app/src/templates').then(() => true).catch(() => false);
      const templatePath = isDocker
        ? path.join('/app/src/templates', `${templateName}.html`)
        : path.join(__dirname, '../templates', `${templateName}.html`);

      templateContent = await fs.readFile(templatePath, 'utf-8');
      // Cache it for next time
      this.templateCache.set(templateName, templateContent);
    }

    const template = handlebars.compile(templateContent);
    const html = template(data);

    const page = await this.browser!.newPage();

    try {
      // External resources (web fonts, a remote logo) must not stall a document: after the cap we print what has loaded.
      try {
        await page.setContent(html, { waitUntil: 'load', timeout: EXTERNAL_RESOURCE_TIMEOUT_MS });
      } catch (error) {
        if (!(error instanceof Error) || error.name !== 'TimeoutError') throw error;
        logger.warn('External resources did not finish loading, generating the PDF anyway', { templateName });
      }

      await page.pdf({
        path: outputPath,
        format: 'A4',
        landscape: options.landscape ?? false,
        printBackground: true,
        margin: {
          top: options.verticalMargin ?? '20mm',
          right: '15mm',
          bottom: options.verticalMargin ?? '20mm',
          left: '15mm',
        },
      });
    } finally {
      await page.close();
    }

    logger.info('PDF generated successfully', { templateName, outputPath });

    return outputPath;
  }
}

export const pdfGenerator = new PDFGenerator();

// Romanian month names
const ROMANIAN_MONTHS = [
  'Ianuarie', 'Februarie', 'Martie', 'Aprilie', 'Mai', 'Iunie',
  'Iulie', 'August', 'Septembrie', 'Octombrie', 'Noiembrie', 'Decembrie'
];

// Format date as dd.MM.yyyy (e.g., 12.10.2025)
handlebars.registerHelper('formatDate', (date: Date | string) => {
  if (!date) return '';
  const d = new Date(date);
  if (isNaN(d.getTime())) return ''; // Invalid date
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}.${month}.${year}`;
});

// Format date with Romanian month name (e.g., "12 Octombrie 2025")
handlebars.registerHelper('formatDateLong', (date: Date | string) => {
  if (!date) return '';
  const d = new Date(date);
  if (isNaN(d.getTime())) return ''; // Invalid date
  const day = d.getDate(); // No padding for long format
  const month = ROMANIAN_MONTHS[d.getMonth()];
  const year = d.getFullYear();
  return `${day} ${month} ${year}`;
});

// Today's date as dd.MM.yyyy
handlebars.registerHelper('today', () => {
  const d = new Date();
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}.${month}.${year}`;
});

// Today's date with Romanian month name (e.g., "12 Octombrie 2025")
handlebars.registerHelper('todayLong', () => {
  const d = new Date();
  const day = d.getDate();
  const month = ROMANIAN_MONTHS[d.getMonth()];
  const year = d.getFullYear();
  return `${day} ${month} ${year}`;
});

handlebars.registerHelper('eq', (a: unknown, b: unknown) => {
  return a === b;
});
