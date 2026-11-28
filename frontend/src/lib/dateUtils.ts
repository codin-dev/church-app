/**
 * Formats a Date object to YYYY-MM-DD string using local time.
 * This avoids the off-by-one error often caused by toISOString() 
 * which converts to UTC.
 */
export function formatDateISO(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

/**
 * Parses a birth date as a calendar day. A bare `YYYY-MM-DD` string is read as a local
 * date (new Date() would read it as UTC midnight and can land on the previous day).
 */
function toCalendarDate(value: Date | string): Date | null {
    if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value);
    return isNaN(d.getTime()) ? null : d;
}

/**
 * Age in full years on `today`: the year difference, minus one until this year's birthday.
 * Returns null when the birth date is missing or invalid.
 */
export function calculateAge(birthDate: Date | string | null | undefined, today: Date = new Date()): number | null {
    if (!birthDate) return null;
    const birth = toCalendarDate(birthDate);
    if (!birth) return null;
    let age = today.getFullYear() - birth.getFullYear();
    const monthDiff = today.getMonth() - birth.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) age--;
    return age;
}
