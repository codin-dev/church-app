'use client';

import { Dialog } from '@/components/feedback/Dialog';
import { useEffect, useRef } from 'react';
import { PlusSquare, Share, X } from 'lucide-react';

interface IosInstallDialogProps {
  onClose: () => void;
}

const STEPS = [
  { icon: Share, text: 'Apăsați butonul Partajare din Safari (pătratul cu săgeata în sus).' },
  { icon: PlusSquare, text: 'Alegeți „Adaugă pe ecranul principal”. Dacă nu îl vedeți, derulați lista în jos.' },
  { icon: null, text: 'Apăsați „Adaugă”. Aplicația apare pe ecran, ca oricare altă aplicație.' },
];

/** iPhone / iPad have no install button: the app is added from Safari's Share menu. */
export function IosInstallDialog({ onClose }: IosInstallDialogProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
  }, [onClose]);

  return (
    <Dialog onDismiss={onClose} labelledBy="ios-install-title">
      <div
        className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-sheet"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="ios-install-title" className="font-display text-2xl font-semibold text-ink">
            Instalați aplicația
          </h2>
          <button
            ref={closeRef}
            type="button"
            data-dismiss
            aria-label="Închide"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <ol className="mt-5 space-y-4">
          {STEPS.map((step, index) => (
            <li key={index} className="flex gap-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-base font-semibold text-brand-ink">
                {index + 1}
              </span>
              <p className="pt-1 text-lg leading-relaxed text-ink-body">
                {step.icon && <step.icon className="mr-1.5 inline h-5 w-5 -mt-1 text-brand-ink" aria-hidden="true" />}
                {step.text}
              </p>
            </li>
          ))}
        </ol>
        <button
          type="button"
          data-dismiss
          className="mt-6 w-full min-h-12 rounded-xl bg-brand px-5 text-lg font-semibold text-white hover:bg-brand-deep"
        >
          Am înțeles
        </button>
      </div>
    </Dialog>
  );
}
