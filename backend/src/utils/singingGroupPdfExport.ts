/// <reference lib="dom" />
// page.evaluate() callbacks below run inside Puppeteer's headless browser, so they use DOM types.
/**
 * Singing Group Schedule PDF Export Utility
 * Generates PDF documents for singing group schedules using Puppeteer with HTML template
 */

import puppeteer from 'puppeteer';
import * as fs from 'fs/promises';
import * as path from 'path';
import {
  SingingGroupSchedule,
  SingingGroupSlot,
  SingingGroupSlotOverride,
  SingingGroupSlotExtra,
} from '../repositories/SingingGroupRepository';
import { MemberUnavailability } from '../repositories/ScheduleRepository';

export type ScheduleWithDetails = SingingGroupSchedule & {
  slots: SingingGroupSlot[];
  overrides: SingingGroupSlotOverride[];
  extras: SingingGroupSlotExtra[];
};

interface GroupInfo {
  id: number;
  name: string;
  members: {
    member_id: number;
    member_name: string;
    voice_type: string;
    is_floating: boolean;
    service_restriction: string | null;
  }[];
}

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

function buildTableHtml(
  schedule: ScheduleWithDetails,
  groups: GroupInfo[],
  unavailabilities: MemberUnavailability[],
): string {
  const groupMap = new Map(groups.map(g => [g.id, g]));

  // Build unavailability lookup: "memberId|date|service" or "memberId|date" (full day)
  const unavailSet = new Set<string>();
  for (const u of unavailabilities) {
    const date = toDateStr(u.unavailable_date);
    if (u.service_label) {
      unavailSet.add(`${u.member_id}|${date}|${u.service_label}`);
    } else {
      unavailSet.add(`${u.member_id}|${date}`);
    }
  }
  const isMemberUnavailable = (memberId: number, date: string, service: string) =>
    unavailSet.has(`${memberId}|${date}|${service}`) || unavailSet.has(`${memberId}|${date}`);

  // Get unique dates and services
  const dates = [...new Set(schedule.slots.map(s => toDateStr(s.slot_date)))].sort();
  const services = [...new Set(schedule.slots.map(s => s.service_label))];

  // Build slot lookup
  const slotMap = new Map<string, SingingGroupSlot>();
  for (const slot of schedule.slots) {
    slotMap.set(`${toDateStr(slot.slot_date)}|${slot.service_label}`, slot);
  }

  // Build override lookup: slotId → overrides[]
  const overridesBySlot = new Map<number, SingingGroupSlotOverride[]>();
  for (const o of schedule.overrides) {
    if (!overridesBySlot.has(o.slot_id)) overridesBySlot.set(o.slot_id, []);
    overridesBySlot.get(o.slot_id)!.push(o);
  }

  // Build extras lookup: slotId → extras[]
  const extrasBySlot = new Map<number, SingingGroupSlotExtra[]>();
  for (const e of schedule.extras) {
    if (!extrasBySlot.has(e.slot_id)) extrasBySlot.set(e.slot_id, []);
    extrasBySlot.get(e.slot_id)!.push(e);
  }

  // Alternating shading
  const shadedDates = new Set(dates.filter((_, i) => i % 2 === 1));

  // Column headers
  let html = `<table>\n<thead>\n  <tr>\n    <th class="col-data">Data</th>`;
  for (const svc of services) {
    const cls = (svc === 'Dimineata' || svc === 'Dimineață') ? 'col-dimineata' : 'col-seara';
    html += `\n    <th class="${cls}">${escapeHtml(svc)}</th>`;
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

      const group = groupMap.get(slot.singing_group_id);
      if (!group) {
        html += `\n    <td style="color:#d1d5db;font-style:italic">—</td>`;
        continue;
      }

      const slotOverrides = overridesBySlot.get(slot.id) || [];
      const slotExtras = extrasBySlot.get(slot.id) || [];
      const overrideMap = new Map(slotOverrides.map(o => [o.original_member_id, o]));

      html += `\n    <td>`;
      html += `<div class="group-name">${escapeHtml(group.name)}</div>`;

      for (const member of group.members) {
        const override = overrideMap.get(member.member_id);
        const isRestricted = member.is_floating && member.service_restriction && member.service_restriction !== svc;
        const isRemoved = override && !override.replacement_member_id;
        const isReplaced = override && override.replacement_member_id;
        const isUnavailable = isMemberUnavailable(member.member_id, date, svc);

        const leadBadge = member.voice_type === 'lead' ? ' <span class="lead-badge">L</span>' : '';
        const unavailBadge = isUnavailable && !isRemoved && !isReplaced ? ' <span class="unavail-tag">indisponibil</span>' : '';

        if (isRemoved) {
          html += `<div class="member removed">${escapeHtml(member.member_name)}${leadBadge} <span class="absent-tag">absent</span></div>`;
        } else if (isReplaced) {
          html += `<div class="member replaced">${escapeHtml(member.member_name)}${leadBadge}</div>`;
          html += `<div class="member"><span class="replacement">→ ${escapeHtml(override.replacement_member_name || '')}</span></div>`;
        } else if (isRestricted) {
          html += `<div class="member restricted">${escapeHtml(member.member_name)}${leadBadge} <span class="restriction-tag">(${escapeHtml(member.service_restriction!)})</span></div>`;
        } else if (isUnavailable) {
          html += `<div class="member unavailable">${escapeHtml(member.member_name)}${leadBadge}${unavailBadge}</div>`;
        } else {
          html += `<div class="member">${escapeHtml(member.member_name)}${leadBadge}</div>`;
        }
      }

      // Extras
      for (const extra of slotExtras) {
        html += `<div class="member extra-member">+ ${escapeHtml(extra.member_name)}</div>`;
      }

      html += `</td>`;
    }

    html += `\n  </tr>`;
  }

  html += '\n</tbody>\n</table>';
  return html;
}

async function generateScheduleHtml(
  schedule: ScheduleWithDetails,
  groups: GroupInfo[],
  unavailabilities: MemberUnavailability[],
): Promise<string> {
  const templatePath = path.join(__dirname, '../templates/singing-group-schedule-pdf.html');
  const template = await fs.readFile(templatePath, 'utf-8');

  const tableHtml = buildTableHtml(schedule, groups, unavailabilities);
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

export async function generateSingingGroupSchedulePdf(
  schedule: ScheduleWithDetails,
  groups: GroupInfo[],
  unavailabilities: MemberUnavailability[] = [],
): Promise<Buffer> {
  const html = await generateScheduleHtml(schedule, groups, unavailabilities);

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
 * Generate PNG image for a singing group schedule using Puppeteer screenshot.
 * Renders title + table only, tightly cropped to content with no whitespace.
 */
export async function generateSingingGroupScheduleImage(
  schedule: ScheduleWithDetails,
  groups: GroupInfo[],
  unavailabilities: MemberUnavailability[] = [],
): Promise<Buffer> {
  const html = await generateScheduleHtml(schedule, groups, unavailabilities);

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

export function generateSingingGroupSchedulePdfFilename(schedule: ScheduleWithDetails): string {
  const sanitized = schedule.title
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .replace(/\s+/g, '_')
    .toLowerCase();
  return `${sanitized}.pdf`;
}

export function generateSingingGroupScheduleImageFilename(schedule: ScheduleWithDetails): string {
  const sanitized = schedule.title
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .replace(/\s+/g, '_')
    .toLowerCase();
  return `${sanitized}.png`;
}
