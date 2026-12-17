'use client';

import { Dialog } from '@/components/feedback/Dialog';
import { X } from 'lucide-react';

interface BottomSheetProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Stays at the bottom while the content scrolls (the main button) */
  footer?: React.ReactNode;
  expanded?: boolean;
  busy?: boolean;
}

/** Rises from the bottom on phones, where the thumb is; a centred dialog on wider screens. */
export default function BottomSheet({ title, onClose, children, footer, expanded, busy }: BottomSheetProps) {
  return (
    <Dialog onDismiss={onClose} protectChanges={expanded} expanded={expanded} busy={busy} label={title}>
      <div className="relative flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-surface shadow-navy animate-fadeIn sm:max-w-lg sm:rounded-3xl">
        <div className="mx-auto mt-2 h-1.5 w-12 rounded-full bg-slate-300 sm:hidden" aria-hidden />
        <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-3">
          <h2 className="font-display text-2xl font-semibold text-ink">{title}</h2>
          <button type="button" data-dismiss aria-label="Închide"
            className="-mr-2 flex h-12 w-12 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100">
            <X className="h-6 w-6" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-4">{children}</div>
        {footer && (
          <div className="border-t border-line px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>
        )}
      </div>
    </Dialog>
  );
}
