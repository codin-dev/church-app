'use client';

import { useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';
import type { Letter } from '@/lib/letterApi';
import LetterStateBadge from './LetterStateBadge';

interface Props {
  id: string;
  heading: ReactNode;
  note?: string;
  letters: Letter[];
  download: (letter: Letter) => Promise<void>;
}

/** A card on Documentele mele listing issued letters, each with a download button */
export default function LetterDownloadList({ id, heading, note, letters, download }: Props) {
  const [error, setError] = useState('');

  const run = async (letter: Letter) => {
    setError('');
    try {
      await download(letter);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Scrisoarea nu a putut fi descărcată.');
    }
  };

  return (
    <section className="mb-6 rounded-2xl border border-line bg-white shadow-sm" aria-labelledby={id}>
      <div className="border-b border-line px-4 py-3 sm:px-6">
        <h2 id={id} className="flex items-center gap-2 text-lg font-semibold text-slate-900">{heading}</h2>
        {note && <p className="mt-1 text-sm text-slate-600">{note}</p>}
      </div>
      <ul className="divide-y divide-slate-200">
        {letters.map(letter => (
          <li key={letter.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-slate-900">{letter.title}</span>
                {letter.state === 'cancelled' && <LetterStateBadge state="cancelled" />}
              </div>
              <p className="mt-0.5 text-sm text-slate-600">{letter.letterNumber}</p>
            </div>
            <button
              type="button"
              onClick={() => void run(letter)}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line-strong px-4 font-medium text-brand-ink hover:bg-slate-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" /> Descarcă
            </button>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="border-t border-line px-4 py-3 text-sm text-red-800 sm:px-6">{error}</p>}
    </section>
  );
}
