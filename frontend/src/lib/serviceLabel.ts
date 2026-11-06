// Service names are stored as ASCII keys ('Dimineata', 'Seara') and used in lookups and
// comparisons; only their display form gets Romanian diacritics.
const DISPLAY: Record<string, string> = {
  Dimineata: 'Dimineața',
};

export function formatServiceLabel(label: string | null | undefined): string {
  if (!label) return '';
  return DISPLAY[label] ?? label;
}
