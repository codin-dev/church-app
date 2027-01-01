/// <reference lib="dom" />
// page.evaluate() callbacks below run inside Puppeteer's headless browser, so they use DOM types.
/**
 * Singing Schedule PDF Export Utility
 * Generates PDF documents for singing schedules using Puppeteer with HTML template
 */

import { memberSingingRole } from './memberSingingRole';
import puppeteer from 'puppeteer';
import * as fs from 'fs/promises';
import * as path from 'path';
import type { SingingSchedule, SingingSlot, Assignment } from '../repositories/SingingRepository';

type ScheduleWithDetails = SingingSchedule & { slots: SingingSlot[]; assignments: Assignment[] };

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function renderTemplate(template: string, data: Record<string, any>): string {
  let result = template;
  result = result.replace(/\{\{\{(\w+)\}\}\}/g, (_match, varName) => data[varName] || '');
  result = result.replace(/\{\{(\w+)\}\}/g, (_match, varName) => {
    const value = data[varName];
    return value != null ? escapeHtml(String(value)) : '';
  });
  return result;
}

function toDateStr(d: string | Date): string {
  if (typeof d === 'string') return d.slice(0, 10);
  return d.toISOString().slice(0, 10);
}

const DAY_NAMES = ['Duminică', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă'];
const MONTHS = ['Ianuarie', 'Februarie', 'Martie', 'Aprilie', 'Mai', 'Iunie', 'Iulie', 'August', 'Septembrie', 'Octombrie', 'Noiembrie', 'Decembrie'];
const MONTHS_SHORT = ['Ian', 'Feb', 'Mar', 'Apr', 'Mai', 'Iun', 'Iul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDateRo(dateStr: string): { dayName: string; dateLabel: string } {
  const date = new Date(dateStr + 'T12:00:00');
  return {
    dayName: DAY_NAMES[date.getDay()] || '',
    dateLabel: `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`,
  };
}

function formatPeriod(startDate: string, endDate: string): string {
  const start = new Date(startDate + 'T12:00:00');
  const end = new Date(endDate + 'T12:00:00');
  const fmt = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  return `${fmt(start)} — ${fmt(end)}`;
}

function serviceHtml(schedule: ScheduleWithDetails, slotId: number) {
  // Seat position also reveals the vocal part. Order the voices by name.
  const assigned = schedule.assignments.filter(a => a.slot_id === slotId);
  const voices = assigned.filter(a => a.team_role === 'lead' || a.team_role === 'backup')
    .map(a => a.member_name).sort((a, b) => a.localeCompare(b, 'ro'));
  const musicians = assigned.filter(a => a.team_role !== 'lead' && a.team_role !== 'backup');
  const plan = schedule.config.teamPlan;
  const missing = plan ? plan.lead + plan.backup - voices.length : 0;
  const lines: string[] = [];
  if (voices.length || missing > 0) {
    lines.push('<strong>Voci</strong>', ...voices.map(name => '<div>' + escapeHtml(name) + '</div>'));
    if (missing > 0) lines.push('<div>Locuri libere · ' + missing + '</div>');
  }
  for (const person of musicians) {
    const { label } = memberSingingRole(person.team_role);
    lines.push(`<div class="accompaniment"><strong>${label}</strong><br>${escapeHtml(person.member_name)}</div>`);
  }
  if (plan?.organ && !musicians.length) {
    lines.push('<div class="accompaniment"><strong>Acompaniament</strong><br>Loc liber</div>');
  }
  return lines.join('');
}

function buildTableHtml(
  schedule: ScheduleWithDetails,
): string {
  // Get unique dates and services
  const dates = [...new Set(schedule.slots.map(s => toDateStr(s.slot_date)))].sort();
  const services = [...new Set(schedule.slots.map(s => s.service_label))];

  // Build slot lookup
  const slotMap = new Map<string, SingingSlot>();
  for (const slot of schedule.slots) {
    slotMap.set(`${toDateStr(slot.slot_date)}|${slot.service_label}`, slot);
  }

  // Alternating shading
  const shadedDates = new Set(dates.filter((_, i) => i % 2 === 1));

  // Column headers
  let html = `<table>\n<thead>\n  <tr>\n    <th class="col-data">Data</th>`;
  for (const svc of services) {
    const cls = (svc === 'Dimineata' || svc === 'Dimineață') ? 'col-dimineata' : 'col-seara';
    html += `\n    <th class="${cls}">${escapeHtml(svc === 'Dimineata' ? 'Dimineața' : svc)}</th>`;
  }
  html += `\n  </tr>\n</thead>\n<tbody>`;

  for (const date of dates) {
    const { dayName, dateLabel } = formatDateRo(date);
    const bg = shadedDates.has(date) ? '#f8fafc' : '#ffffff';

    html += `\n  <tr style="background:${bg}">`;

    // Date cell
    html += `\n    <td class="cell-data">
      <div class="day-name">${escapeHtml(dayName)}</div>
      <div class="date-label">${escapeHtml(dateLabel)}</div>
    </td>`;

    // Service cells
    for (const svc of services) {
      const slot = slotMap.get(`${date}|${svc}`);
      if (!slot) {
        html += `\n    <td style="color:#d1d5db">—</td>`;
        continue;
      }

      html += '<td>' + serviceHtml(schedule, slot.id) + '</td>';
    }
    html += `\n  </tr>`;
  }

  html += '\n</tbody>\n</table>';
  return html;
}

export async function generateScheduleHtml(
  schedule: ScheduleWithDetails,
): Promise<string> {
  const templatePath = path.join(__dirname, '../templates/singing-schedule-pdf.html');
  const template = await fs.readFile(templatePath, 'utf-8');

  const tableHtml = buildTableHtml(schedule);
  const period = formatPeriod(
    toDateStr(schedule.start_date),
    toDateStr(schedule.end_date),
  );

  return renderTemplate(template, {
    title: schedule.title,
    period,
    tableHtml,
  });
}

export async function generateSingingSchedulePdf(
  schedule: ScheduleWithDetails,
): Promise<Buffer> {
  const html = await generateScheduleHtml(schedule);

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    const pdfBuffer = await page.pdf({
      format: 'A4',
      landscape: true,
      printBackground: true,
      margin: { top: '15mm', right: '10mm', bottom: '15mm', left: '10mm' },
    });
    return Buffer.from(pdfBuffer);
  } finally {
    await browser.close();
  }
}

/**
 * Generate PNG image for a singing schedule using Puppeteer screenshot.
 * Renders title + table only, tightly cropped to content with no whitespace.
 */
export async function generateSingingScheduleImage(
  schedule: ScheduleWithDetails,
): Promise<Buffer> {
  const html = await generateScheduleHtml(schedule);

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1600, height: 800, deviceScaleFactor: 2 });
    await page.setContent(html, { waitUntil: 'load' });

    // Remove footer, tighten padding, make content shrink-wrap
    await page.evaluate(() => {
      const footer = document.querySelector('.footer');
      if (footer) footer.remove();
      document.body.style.padding = '20px';
      document.body.style.margin = '0';
      document.body.style.display = 'inline-block';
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

export function generateSingingSchedulePdfFilename(schedule: ScheduleWithDetails): string {
  const sanitized = schedule.title
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .replace(/\s+/g, '_')
    .toLowerCase();
  return `${sanitized}.pdf`;
}

export function generateSingingScheduleImageFilename(schedule: ScheduleWithDetails): string {
  const sanitized = schedule.title
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .replace(/\s+/g, '_')
    .toLowerCase();
  return `${sanitized}.png`;
}
