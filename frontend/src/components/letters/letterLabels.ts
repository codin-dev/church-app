import type { LetterState, LetterVariant } from '@/lib/letterApi';

/** Who a letter's text speaks to */
export const VARIANT_LABELS: Record<LetterVariant, string> = {
  M: 'Frate',
  F: 'Soră',
  N: 'Neutru',
};

export const VARIANT_HINTS: Record<LetterVariant, string> = {
  M: 'pentru un frate',
  F: 'pentru o soră',
  N: 'pentru o instituție sau altă persoană',
};

export const STATE_LABELS: Record<LetterState, { label: string; tone: string }> = {
  draft: { label: 'Ciornă', tone: 'bg-amber-50 text-amber-800 border-amber-200' },
  issued: { label: 'Emisă', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  cancelled: { label: 'Anulată', tone: 'bg-red-50 text-red-800 border-red-200' },
};
