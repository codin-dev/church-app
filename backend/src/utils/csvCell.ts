/**
 * CSV cells that spreadsheet apps open as plain text.
 *
 * Excel, LibreOffice and Google Sheets treat a cell starting with `=`, `+`, `-`, `@`, a tab or a carriage return
 * as a formula. Members can type such text (their address, a public form), so every CSV export runs its values
 * through here. A leading `'` keeps the text as text. A plain number such as `-12.5` or a phone number such as
 * `+40 722 000 000` stays as it is: a spreadsheet reads it as a number, never as a formula.
 */

const FORMULA_START = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^[+-][\d\s.,()]*$/;

/** The value as text, with a `'` in front when a spreadsheet would read it as a formula. */
export function neutralizeFormula(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (!FORMULA_START.test(text) || PLAIN_NUMBER.test(text)) return text;
  return `'${text}`;
}

/** One quoted CSV cell: formula-safe, with inner quotes doubled. */
export function csvCell(value: unknown): string {
  return `"${neutralizeFormula(value).replace(/"/g, '""')}"`;
}

/** Rows of cells as CSV text (CRLF line ends, as RFC 4180 and Excel expect). */
export function toCsv(rows: unknown[][]): string {
  return rows.map(row => row.map(csvCell).join(',')).join('\r\n');
}

/** A copy of each record with every value made formula-safe, for writers that do their own quoting. */
export function neutralizeRecords(records: Record<string, unknown>[]): Record<string, string>[] {
  return records.map(record =>
    Object.fromEntries(Object.entries(record).map(([key, value]) => [key, neutralizeFormula(value)]))
  );
}
