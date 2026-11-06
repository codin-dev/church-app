/// <reference lib="dom" />
// page.evaluate() callbacks below run inside Puppeteer's headless browser, so they use DOM types.
/**
 * Schedule PDF Export Utility
 * Generates PDF documents for schedules using Puppeteer with HTML template
 */

import puppeteer from 'puppeteer';
import * as fs from 'fs/promises';
import * as path from 'path';
import { Schedule, ScheduleSlot } from '../repositories/ScheduleRepository';

export type ScheduleWithSlots = Schedule & { slots: ScheduleSlot[] };

/**
 * Simple template engine (replaces {{variable}} and {{{html}}})
 */
function renderTemplate(template: string, data: Record<string, any>): string {
  let result = template;

  result = result.replace(/\{\{#if\s+(\w+)\}\}([\s\S]*?)\{\{\/if\}\}/g, (_match, varName, content) => {
    return data[varName] ? content : '';
  });

  result = result.replace(/\{\{\{(\w+)\}\}\}/g, (_match, varName) => {
    return data[varName] || '';
  });

  result = result.replace(/\{\{(\w+)\}\}/g, (_match, varName) => {
    const value = data[varName];
    return value != null ? escapeHtml(String(value)) : '';
  });

  return result;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Normalize a date value (string or Date) to YYYY-MM-DD string
 */
function toDateStr(d: string | Date): string {
  if (typeof d === 'string') return d.slice(0, 10);
  return d.toISOString().slice(0, 10);
}

/**
 * Format a date string as Romanian-style display (e.g., "Duminică, 2 Mar")
 */
function formatDateRo(dateStr: string): string {
  const date = new Date(dateStr + 'T12:00:00');
  const days = ['Duminică', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă'];
  const months = ['Ian', 'Feb', 'Mar', 'Apr', 'Mai', 'Iun', 'Iul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${days[date.getDay()]}, ${date.getDate()} ${months[date.getMonth()]}`;
}

/**
 * Format period display (e.g., "2 Mar 2025 — 30 Mar 2025")
 */
function formatPeriod(startDate: string, endDate: string): string {
  const months = ['Ianuarie', 'Februarie', 'Martie', 'Aprilie', 'Mai', 'Iunie', 'Iulie', 'August', 'Septembrie', 'Octombrie', 'Noiembrie', 'Decembrie'];
  const start = new Date(startDate + 'T12:00:00');
  const end = new Date(endDate + 'T12:00:00');
  const fmt = (d: Date) => `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
  return `${fmt(start)} — ${fmt(end)}`;
}

interface SlotGroup {
  key: string;
  slotDate: string;
  serviceLabel: string;
  dayLabel: string;
  predicaSlots: ScheduleSlot[];
  indemnSlots: ScheduleSlot[];
  rowCount: number;
}

/**
 * Build slot groups matching the UI layout: grouped by (date, service),
 * Predică in one column with rowspan, Îndemn one row each.
 */
function buildSlotGroups(schedule: ScheduleWithSlots): SlotGroup[] {
  const predicaNames = new Set(['Predică', 'Predica']);
  const groupMap = new Map<string, SlotGroup>();

  for (const slot of schedule.slots) {
    const dateStr = toDateStr(slot.slot_date);
    const key = `${dateStr}_${slot.service_label}`;

    if (!groupMap.has(key)) {
      groupMap.set(key, {
        key,
        slotDate: dateStr,
        serviceLabel: slot.service_label,
        dayLabel: formatDateRo(dateStr),
        predicaSlots: [],
        indemnSlots: [],
        rowCount: 0,
      });
    }

    const group = groupMap.get(key)!;
    if (predicaNames.has(slot.role_type_name)) {
      group.predicaSlots.push(slot);
    } else {
      group.indemnSlots.push(slot);
    }
  }

  for (const group of groupMap.values()) {
    group.predicaSlots.sort((a, b) => a.slot_order - b.slot_order);
    group.indemnSlots.sort((a, b) => a.slot_order - b.slot_order);
    group.rowCount = Math.max(group.predicaSlots.length, group.indemnSlots.length, 1);
  }

  return [...groupMap.values()].sort((a, b) => {
    const dc = a.slotDate.localeCompare(b.slotDate);
    if (dc !== 0) return dc;
    return a.serviceLabel.localeCompare(b.serviceLabel);
  });
}

/**
 * Get ISO week number for a date string (YYYY-MM-DD)
 */
function getIsoWeek(dateStr: string): number {
  const d = new Date(dateStr + 'T12:00:00');
  const dayOfYear = Math.floor((d.getTime() - new Date(d.getFullYear(), 0, 1).getTime()) / 86400000) + 1;
  const weekDay = (d.getDay() + 6) % 7; // Mon=0
  return Math.floor((dayOfYear - weekDay + 10) / 7);
}

/**
 * Build an HTML table matching the UI layout (rowspan for Data and Predică)
 * with week separators between different ISO weeks.
 */
function buildTableHtml(schedule: ScheduleWithSlots): string {
  const groups = buildSlotGroups(schedule);

  let html = `<table>
<thead>
  <tr>
    <th class="col-data">Data</th>
    <th class="col-predica">Predică</th>
    <th class="col-indemn">Îndemn</th>
  </tr>
</thead>
<tbody>`;

  let prevWeek: number | null = null;

  groups.forEach((group, groupIdx) => {
    const currentWeek = getIsoWeek(group.slotDate);
    const isLastGroup = groupIdx === groups.length - 1;
    const isMorning = group.serviceLabel === 'Dimineata' || group.serviceLabel === 'Dimineață';
    const badgeClass = isMorning ? 'dimineata' : 'seara';

    // Week separator
    if (prevWeek !== null && currentWeek !== prevWeek) {
      html += `\n  <tr class="week-separator"><td colspan="3"></td></tr>`;
    }
    prevWeek = currentWeek;

    for (let rowIdx = 0; rowIdx < group.rowCount; rowIdx++) {
      const predicaSlot = group.predicaSlots[rowIdx];
      const indemnSlot = group.indemnSlots[rowIdx];
      const isFirstRow = rowIdx === 0;
      const isLastRow = rowIdx === group.rowCount - 1;
      const isGroupBorder = isLastRow && !isLastGroup;

      html += `\n  <tr>`;

      // Data cell — only on first row, rowspan covers entire group
      if (isFirstRow) {
        const borderBottom = isGroupBorder ? 'border-bottom: 1px solid #d1d5db;' : '';
        html += `
    <td class="cell-data" rowspan="${group.rowCount}" style="${borderBottom}">
      <div class="day-name">${escapeHtml(group.dayLabel)}</div>
      <span class="service-badge ${badgeClass}">${escapeHtml(group.serviceLabel)}</span>
    </td>`;

        // Predică cell — rowspan covers entire group
        const predicaName = predicaSlot?.member_name || '';
        html += `
    <td class="cell-predica${predicaName ? '' : ' cell-empty'}" rowspan="${group.rowCount}" style="${borderBottom}">${escapeHtml(predicaName || '—')}</td>`;
      }

      // Îndemn cell — one per row
      const indemnName = indemnSlot?.member_name || '';
      const indemnBorder = isGroupBorder ? ' style="border-bottom: 1px solid #d1d5db;"' : '';
      html += `
    <td class="cell-indemn${indemnName ? '' : ' cell-empty'}"${indemnBorder}>${escapeHtml(indemnName || '—')}</td>`;

      html += '\n  </tr>';
    }
  });

  html += '\n</tbody>\n</table>';
  return html;
}

/**
 * Generate the full HTML for the schedule PDF
 */
async function generateScheduleHtml(schedule: ScheduleWithSlots): Promise<string> {
  const templatePath = path.join(__dirname, '../templates/schedule-pdf.html');
  const template = await fs.readFile(templatePath, 'utf-8');

  const tableHtml = buildTableHtml(schedule);
  const period = formatPeriod(
    toDateStr(schedule.start_date),
    toDateStr(schedule.end_date)
  );

  return renderTemplate(template, {
    title: schedule.title,
    period,
    tableHtml,
  });
}

/**
 * Generate PDF for a schedule using Puppeteer with HTML template
 * Returns a Buffer containing the PDF
 */
export async function generateSchedulePdf(schedule: ScheduleWithSlots): Promise<Buffer> {
  const html = await generateScheduleHtml(schedule);

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();

    await page.setContent(html, {
      waitUntil: 'load',
    });

    const pdfBuffer = await page.pdf({
      format: 'A4',
      landscape: true,
      printBackground: true,
      margin: {
        top: '15mm',
        right: '10mm',
        bottom: '15mm',
        left: '10mm',
      },
    });

    return Buffer.from(pdfBuffer);
  } finally {
    await browser.close();
  }
}

/**
 * Generate PNG image for a schedule using Puppeteer screenshot.
 * Renders title + table only, tightly cropped to content with no whitespace.
 */
export async function generateScheduleImage(schedule: ScheduleWithSlots): Promise<Buffer> {
  const html = await generateScheduleHtml(schedule);

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();
    // Start wide to let content lay out naturally
    await page.setViewport({ width: 1600, height: 800, deviceScaleFactor: 2 });
    await page.setContent(html, { waitUntil: 'load' });

    // Remove footer, tighten padding, and make table full width
    await page.evaluate(() => {
      const footer = document.querySelector('.footer');
      if (footer) footer.remove();
      document.body.style.padding = '20px';
      document.body.style.margin = '0';
      document.body.style.display = 'inline-block';
      // Force table to use auto width so it shrinks to content
      const table = document.querySelector('table');
      if (table) table.style.width = 'auto';
    });

    // Measure actual content dimensions
    const contentSize = await page.evaluate(() => ({
      width: Math.ceil(document.body.scrollWidth),
      height: Math.ceil(document.body.scrollHeight),
    }));

    // Resize viewport to exact content size
    await page.setViewport({
      width: contentSize.width,
      height: contentSize.height,
      deviceScaleFactor: 2,
    });

    const screenshot = await page.screenshot({
      type: 'png',
      fullPage: true,
    });

    return Buffer.from(screenshot);
  } finally {
    await browser.close();
  }
}

/**
 * Generate filename for schedule PDF
 */
export function generateSchedulePdfFilename(schedule: ScheduleWithSlots): string {
  const sanitized = schedule.title
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .replace(/\s+/g, '_')
    .toLowerCase();

  return `${sanitized}.pdf`;
}

/**
 * Generate filename for schedule image
 */
export function generateScheduleImageFilename(schedule: ScheduleWithSlots): string {
  const sanitized = schedule.title
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .replace(/\s+/g, '_')
    .toLowerCase();

  return `${sanitized}.png`;
}
