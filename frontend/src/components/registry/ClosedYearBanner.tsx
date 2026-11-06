import { Lock } from 'lucide-react';

/** A closed year can only be looked at. */
export default function ClosedYearBanner({ closingNote }: { closingNote: string | null }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-line bg-slate-100 p-4 text-base text-slate-700">
      <Lock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <p>{closingNote ? `${closingNote} ` : ''}Doar vizualizare.</p>
    </div>
  );
}
