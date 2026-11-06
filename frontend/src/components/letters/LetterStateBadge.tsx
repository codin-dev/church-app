import type { LetterState } from '@/lib/letterApi';
import { STATE_LABELS } from './letterLabels';

/** Ciornă / Emisă / Anulată, in plain words */
export default function LetterStateBadge({ state }: { state: LetterState }) {
  const { label, tone } = STATE_LABELS[state];
  return <span className={`inline-flex rounded-full border px-3 py-0.5 text-xs font-medium ${tone}`}>{label}</span>;
}
