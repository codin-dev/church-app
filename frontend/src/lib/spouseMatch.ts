/** Lowercase words without diacritics, sorted: "Popescu Maria" and "maria popescu" match. */
export function nameKey(name: string | null | undefined): string {
  return (name ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[\s-]+/)
    .filter(Boolean)
    .sort()
    .join(' ');
}

interface Candidate {
  id: number;
  full_name: string;
  first_name?: string;
  last_name?: string;
}

/**
 * What the new family form starts with for the spouse, from the name written in the head's
 * member record: the member with that name when there is exactly one, otherwise the name as text.
 */
export function spouseFromRecord<T extends Candidate>(
  spouseName: string | null | undefined,
  candidates: T[]
): { spouseId: number; spouseName: string } {
  const written = (spouseName ?? '').trim();
  const key = nameKey(written);
  if (!key) return { spouseId: 0, spouseName: '' };
  const matches = candidates.filter(candidate =>
    nameKey(candidate.full_name) === key ||
    nameKey(`${candidate.last_name ?? ''} ${candidate.first_name ?? ''}`) === key
  );
  if (matches.length === 1) return { spouseId: matches[0].id, spouseName: '' };
  return { spouseId: 0, spouseName: written };
}
