/** Romanian labels for the coded member fields */
export const GENDER_OPTIONS = [
  { value: '' as const, label: 'Alege…' },
  { value: 'M' as const, label: 'Masculin' },
  { value: 'F' as const, label: 'Feminin' },
];

export const MARITAL_OPTIONS = [
  { value: 'S' as const, label: 'Necăsătorit/ă' },
  { value: 'M' as const, label: 'Căsătorit/ă' },
  { value: 'W' as const, label: 'Văduv/ă' },
  { value: 'D' as const, label: 'Divorțat/ă' },
];

export const METHOD_OPTIONS = [
  { value: 'B' as const, label: 'Botez' },
  { value: 'T' as const, label: 'Transfer' },
];

export function optionLabel(options: { value: string; label: string }[], value: string): string {
  return options.find(option => option.value === value && value !== '')?.label ?? '';
}
