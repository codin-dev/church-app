'use client';

import { useEffect, useRef } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { chromeIntentUrl } from '@/lib/pwa/installPrompt';

interface SamsungInstallDialogProps {
  onClose: () => void;
}

const STEPS = [
  'Apăsați „Deschide în Chrome” de mai jos.',
  'În Chrome, intrați în cont dacă vi se cere.',
  'Apăsați butonul „Instalează” de sus. Aplicația apare pe ecran, ca oricare altă aplicație.',
];

/** Samsung Internet installs the app in a way newer Android phones block, so we send people to Chrome. */
export function SamsungInstallDialog({ onClose }: SamsungInstallDialogProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="samsung-install-title"
        className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-sheet"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="samsung-install-title" className="font-display text-2xl font-semibold text-ink">
            Instalați aplicația din Chrome
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Închide"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <p className="mt-3 text-lg leading-relaxed text-ink-body">
          Din acest browser, telefonul poate bloca aplicația. Din Chrome se instalează fără probleme.
        </p>
        <ol className="mt-5 space-y-4">
          {STEPS.map((text, index) => (
            <li key={index} className="flex gap-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-base font-semibold text-brand-ink">
                {index + 1}
              </span>
              <p className="pt-1 text-lg leading-relaxed text-ink-body">{text}</p>
            </li>
          ))}
        </ol>
        <a
          href={chromeIntentUrl()}
          className="mt-6 flex w-full min-h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-lg font-semibold text-white hover:bg-brand-deep"
        >
          <ExternalLink className="h-5 w-5" aria-hidden="true" />
          Deschide în Chrome
        </a>
        <button
          type="button"
          onClick={onClose}
          className="mt-3 w-full min-h-12 rounded-xl px-5 text-lg font-semibold text-brand-ink hover:bg-slate-100"
        >
          Închide
        </button>
      </div>
    </div>
  );
}
