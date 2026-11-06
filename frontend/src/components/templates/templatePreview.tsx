'use client';

import { useEffect, useState } from 'react';
import { Info } from 'lucide-react';
import previewStyles from './preview.module.css';

/** Pieces shared by the template pages in Settings (Modele adeverințe, Modele scrisori). */

export const today = () => new Date().toLocaleDateString('ro-RO', { day: '2-digit', month: '2-digit', year: 'numeric' });

export const secondaryButtonClass =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface px-4 py-2 text-slate-800 hover:bg-slate-50 disabled:opacity-50';

/** Text set like the PDFs: justified, indented paragraphs */
export const previewBodyClass = previewStyles.body;

/** Fetches a template text filled with sample data, a moment after it stops changing. */
export function usePreview<T>(load: () => Promise<{ success: boolean; data?: T }>, deps: unknown[]) {
  const [preview, setPreview] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const response = await load();
        if (!cancelled && response.success && response.data) {
          setPreview(response.data);
          setFailed(false);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { preview, failed };
}

export const previewFailed = <p className="py-8 text-center text-sm text-red-700">Previzualizarea nu a putut fi încărcată.</p>;
export const previewLoading = <p className="py-10 text-center font-sans text-sm text-slate-500">Se pregătește previzualizarea…</p>;

/** How fields and optional parts work, under a template editor. */
export function TemplateFieldsHint({ extra }: { extra?: string }) {
  return (
    <p className="flex max-w-prose items-start gap-1.5 text-xs leading-5 text-slate-500">
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        <span className="rounded border border-brand-300 bg-brand-50 px-1 text-brand-ink">Câmpurile albastre</span> se completează
        cu datele persoanei. Un câmp gol apare ca „……” ca să-l observi. Textul{' '}
        <span className="border-b border-dashed border-yellow-600 bg-yellow-100 px-0.5">marcat opțional</span> nu apare dacă un
        câmp din el lipsește: selectează textul și apasă „Opțional”.
        {extra}
      </span>
    </p>
  );
}
