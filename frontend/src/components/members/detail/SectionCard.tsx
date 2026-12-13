'use client';

import { ReactNode } from 'react';
import { Pencil } from 'lucide-react';

interface SectionCardProps {
  title: string;
  /** When set, a "Modifică" button opens the edit modal for this card */
  onEdit?: () => void;
  children: ReactNode;
}

/** A white data card of the member page, with an optional edit button in its header */
export default function SectionCard({ title, onEdit, children }: SectionCardProps) {
  return (
    <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="min-w-0 break-words text-xl font-semibold">{title}</h2>
        {onEdit && (
          <button type="button" onClick={onEdit} aria-label={`Modifică ${title}`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-brand-ink hover:bg-brand-50 focus:outline-none focus:ring-2 focus:ring-focus">
            <Pencil className="h-4 w-4" aria-hidden="true" /> Modifică
          </button>
        )}
      </div>
      {children}
    </div>
  );
}

/** One label / value pair inside a card */
export function Field({ label, value, wide }: { label: string; value: ReactNode; wide?: boolean }) {
  if (value === null || value === undefined || value === '') return null;
  return (
    // min-w-0 and break-words keep a long value (a name, a church) inside the card on a phone
    <div className={`min-w-0 ${wide ? 'col-span-2' : ''}`}>
      <p className="text-sm text-slate-600">{label}</p>
      <p className="font-medium break-words">{value}</p>
    </div>
  );
}
