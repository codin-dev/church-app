'use client';

import { useRef, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import type { RegistryEntryDto } from '@/lib/api/registry';
import { formatRegistryNumber } from '@/lib/registryNumber';

/** Older phones and plain-http pages have no Clipboard API: copy through a hidden textarea instead. */
function copyWithTextarea(text: string): boolean {
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.body.removeChild(area);
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the textarea copy.
  }
  return copyWithTextarea(text);
}

/** The number just taken, large, ready to copy into the document or a WhatsApp message. */
export default function TakenNumberCard({ entry, onClose }: { entry: RegistryEntryDto; onClose: () => void }) {
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle');
  const numberRef = useRef<HTMLParagraphElement>(null);
  const text = formatRegistryNumber(entry.number, entry.registeredOn);

  const copy = async () => {
    if (await copyText(text)) {
      setState('copied');
      return;
    }
    // Nothing worked: select the number so a long-press or Ctrl+C copies it.
    const selection = window.getSelection();
    if (numberRef.current && selection) {
      const range = document.createRange();
      range.selectNodeContents(numberRef.current);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    setState('manual');
  };

  const copied = state === 'copied';
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-5" role="status">
      <div className="min-w-0 flex-1">
        <p ref={numberRef} className="font-display text-3xl font-semibold text-ink sm:text-4xl">{text}</p>
        <p className="mt-1 break-words text-base text-slate-700">{entry.subject}</p>
        {state === 'manual' && <p className="mt-2 text-base text-amber-900">Selectează numărul și copiază-l manual.</p>}
      </div>
      <button
        type="button"
        onClick={copy}
        className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-line-strong bg-white px-5 text-base font-semibold text-slate-800 hover:bg-slate-50"
      >
        {copied ? <Check className="h-5 w-5" aria-hidden="true" /> : <Copy className="h-5 w-5" aria-hidden="true" />}
        {copied ? 'Copiat' : 'Copiază'}
      </button>
      <button type="button" onClick={onClose} aria-label="Închide" className="rounded-xl p-2 text-slate-600 hover:bg-white">
        <X className="h-5 w-5" aria-hidden="true" />
      </button>
    </div>
  );
}
