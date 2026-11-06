/**
 * Song PDF Export Utility
 * Generates PDF documents for songs using Puppeteer with HTML template
 */

import puppeteer from 'puppeteer';
import * as fs from 'fs/promises';
import * as path from 'path';

interface ChordAnnotation {
  position: number;
  chord: string;
}

interface LyricsLine {
  text: string;
  chords?: ChordAnnotation[];
}

interface Section {
  type: 'verse' | 'chorus' | 'bridge' | 'instrumental' | 'intro' | 'outro' | 'tab';
  label?: string;
  lines: LyricsLine[];
}

interface ParsedSong {
  metadata: {
    title?: string;
    artist?: string;
    key?: string;
    tempo?: number;
    time_signature?: string;
    copyright?: string;
    number?: string;
  };
  sections: Section[];
}

interface SongData {
  title: string;
  number?: string;
  author?: string;
  copyright?: string;
  original_key?: string;
  tempo?: string;
  time_signature?: string;
  category_name?: string;
  notes?: string;
}

export interface PdfExportOptions {
  showChords: boolean;
  transposeKey?: string;
  fontSize?: number;
  useNumberNotation?: boolean;
  showBassNotes?: boolean;
  capoPosition?: number;
}

/**
 * Simple template engine (replaces {{variable}} and {{{html}}})
 */
function renderTemplate(template: string, data: Record<string, any>): string {
  let result = template;

  // Replace {{#if variable}} blocks
  result = result.replace(/\{\{#if\s+(\w+)\}\}([\s\S]*?)\{\{\/if\}\}/g, (_match, varName, content) => {
    return data[varName] ? content : '';
  });

  // Replace {{{html}}} (unescaped)
  result = result.replace(/\{\{\{(\w+)\}\}\}/g, (_match, varName) => {
    return data[varName] || '';
  });

  // Replace {{variable}} (escaped)
  result = result.replace(/\{\{(\w+)\}\}/g, (_match, varName) => {
    const value = data[varName];
    return value != null ? escapeHtml(String(value)) : '';
  });

  return result;
}

/**
 * Generate HTML content for song PDF
 */
async function generateSongHtml(song: SongData, parsedSong: ParsedSong, options: PdfExportOptions): Promise<string> {
  const { showChords, transposeKey, fontSize = 100, useNumberNotation = false, showBassNotes = false, capoPosition = 0 } = options;

  // Load template
  const templatePath = path.join(__dirname, '../templates/song-pdf.html');
  const template = await fs.readFile(templatePath, 'utf-8');

  // Generate metadata line
  const metadataParts: string[] = [];
  if (song.author) metadataParts.push(`Autor: ${song.author}`);
  if (song.category_name) metadataParts.push(`Categorie: ${song.category_name}`);

  if (transposeKey && transposeKey !== song.original_key) {
    metadataParts.push(`Tonalitate: ${song.original_key} → ${transposeKey}`);
  } else if (song.original_key) {
    metadataParts.push(`Tonalitate: ${song.original_key}`);
  }

  if (song.tempo) metadataParts.push(`Tempo: ${song.tempo}`);
  if (song.time_signature) metadataParts.push(`Măsură: ${song.time_signature}`);

  // Add custom display options
  if (showBassNotes) metadataParts.push(`Note Bass`);
  if (capoPosition > 0) metadataParts.push(`Capo ${capoPosition}`);

  // Generate sections HTML
  let sectionsHtml = '';
  let verseCount = 0;

  for (const section of parsedSong.sections) {
    if (section.type === 'verse') verseCount++;

    // Generate label - ignore custom labels for non-verse/chorus sections
    let sectionLabel: string;
    if (section.type === 'verse' || section.type === 'chorus') {
      sectionLabel = section.label ||
        (section.type === 'verse' ? `Strofă ${verseCount}` : `Refren`);
    } else {
      sectionLabel = getSectionLabel(section.type);
    }

    const linesHtml = section.lines.map(line => renderLine(line, showChords, useNumberNotation, parsedSong.metadata.key || 'C')).join('\n');

    // Add section type as CSS class for styling
    const sectionTypeClass = `section-${section.type}`;

    sectionsHtml += `
      <div class="section">
        <div class="section-label">${escapeHtml(sectionLabel)}</div>
        <div class="section-content ${sectionTypeClass}">
          ${linesHtml}
        </div>
      </div>
    `;
  }

  // Render template
  return renderTemplate(template, {
    title: song.title,
    number: song.number,
    metadata: metadataParts.length > 0 ? metadataParts.join(' • ') : null,
    sections: sectionsHtml,
    notes: song.notes,
    copyright: song.copyright,
    fontSizePercent: fontSize,
    noChords: !showChords,
  });
}

/**
 * Render a single line with chords (using chord-wrapper pattern like browser)
 */
function renderLine(line: LyricsLine, showChords: boolean, useNumberNotation: boolean, songKey: string): string {
  const hasChords = showChords && line.chords && line.chords.length > 0;
  const lineClass = hasChords ? 'line' : 'line line-no-chords';

  if (!hasChords) {
    // When chords are hidden, clean up the text:
    // 1. Remove pattern X_+X (repeated character separated by underscores)
    // 2. Remove remaining underscores
    let displayText = line.text;
    if (!showChords) {
      // Replace pattern: same character separated by one or more underscores -> single character
      // Example: "o_o" or "o__o" or "o___o" -> "o"
      displayText = displayText.replace(/(.)\_{1,}\1/g, '$1');
      // Remove any remaining underscores
      displayText = displayText.replace(/_/g, '');
    }
    return `<div class="${lineClass}">${escapeHtml(displayText)}</div>`;
  }

  // Import chordToNumber function
  const { chordToNumber } = require('./chordNumbering');

  const sortedChords = [...(line.chords || [])].sort((a, b) => a.position - b.position);
  const textParts: string[] = [];
  let lastPos = 0;

  for (const chordAnnotation of sortedChords) {
    // Add text before chord
    if (chordAnnotation.position > lastPos) {
      textParts.push(escapeHtml(line.text.substring(lastPos, chordAnnotation.position)));
    }

    // Convert chord to number notation if requested, otherwise format musical symbols
    let displayChord: string;
    if (useNumberNotation) {
      displayChord = chordToNumber(chordAnnotation.chord, songKey);
    } else {
      // Replace b with ♭ and # with ♯ for regular chords
      displayChord = escapeHtml(chordAnnotation.chord)
        .replace(/#/g, '♯')
        .replace(/b/g, '♭');
    }

    // Add chord wrapper (zero-width) with badge
    // Note: displayChord may contain HTML (like <sup>) when using number notation
    textParts.push(
      `<span class="chord-wrapper"><span class="chordNoStyle">${displayChord}</span></span>`
    );

    lastPos = chordAnnotation.position;
  }

  // Add remaining text
  if (lastPos < line.text.length) {
    textParts.push(escapeHtml(line.text.substring(lastPos)));
  }

  return `<div class="${lineClass}">${textParts.join('')}</div>`;
}

/**
 * Get section label in Romanian
 */
function getSectionLabel(type: string): string {
  const labels: { [key: string]: string } = {
    verse: 'Strofă',
    chorus: 'Refren',
    bridge: 'Punte',
    intro: 'Intro',
    outro: 'Coda',
    instrumental: 'Instrumental',
    tab: 'Tab',
  };
  return labels[type] || type.charAt(0).toUpperCase() + type.slice(1);
}

/**
 * Escape HTML characters
 */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Generate PDF for a song using Puppeteer with HTML template
 * Returns a Buffer containing the PDF
 */
export async function generateSongPdf(
  song: SongData,
  parsedSong: ParsedSong,
  options: PdfExportOptions
): Promise<Buffer> {
  const html = await generateSongHtml(song, parsedSong, options);

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();

    // Set content
    await page.setContent(html, {
      waitUntil: 'load',
    });

    // Generate PDF
    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: {
        top: '20mm',
        right: '20mm',
        bottom: '20mm',
        left: '20mm',
      },
    });

    return Buffer.from(pdfBuffer);
  } finally {
    await browser.close();
  }
}

interface SongData {
  title: string;
}

/**
 * Generate filename for PDF
 */
export function generatePdfFilename(song: SongData): string {
  const sanitized = song.title
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .replace(/\s+/g, '_')
    .toLowerCase();

  return `${sanitized}.pdf`;
}
