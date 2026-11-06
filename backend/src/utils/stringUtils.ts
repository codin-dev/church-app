export function normalizeForSearch(text: string | null | undefined): string {
    if (!text) return '';
    return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Builds a Postgres regex string that matches diacritic variations of the input text.
 * Runs in NodeJS "before hitting database" to ensure the SQL query finds exact or diacritic matches
 * without requiring DB extensions like unaccent.
 */
export function buildDiacriticRegex(search: string): string {
    // Normalize the search string to base characters first
    const normalized = normalizeForSearch(search);

    // Replace base chars with Postgres POSIX regex optional blocks for Romanian diacritics
    const regexPattern = normalized
        .split('')
        .map(char => {
            switch (char) {
                case 'a': return '[aăâ]';
                case 'i': return '[iî]';
                case 's': return '[sșş]';
                case 't': return '[tțţ]';
                // e is usually just e, but just in case
                // case 'e': return '[eéèê]'; // if needed
                default:
                    // Escape regex special characters if user typed them
                    if (/[.*+?^${}()|[\]\\]/.test(char)) {
                        return '\\' + char;
                    }
                    return char;
            }
        })
        .join('');

    return regexPattern;
}
