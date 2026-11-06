/**
 * Formats a Date object to YYYY-MM-DD string using local time.
 * This avoids the off-by-one error caused by toISOString()
 * which converts to UTC before formatting.
 */
export function formatDateISO(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}
