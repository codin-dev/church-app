'use client';

import { Dialog } from '@/components/feedback/Dialog';
import { X } from 'lucide-react';

type RequestDialogProps = {
  id: string;
  title: React.ReactNode;
  size?: 'md' | 'lg' | 'xl';
  busy?: boolean;
  children: React.ReactNode;
} & ({ onClose: () => void; onCancel?: never } | { onClose?: never; onCancel: () => void });

/** Overlay + rounded card shared by the certificate request dialogs. */
export default function RequestDialog({ id, title, size = 'lg', onClose, onCancel, busy, children }: RequestDialogProps) {
  const width = size === 'md' ? 'max-w-md' : size === 'xl' ? 'max-w-4xl' : 'max-w-2xl';
  return (
    <Dialog onDismiss={onClose ?? onCancel} labelledBy={`${id}-title`} expanded={size !== 'md'} protectChanges={!!onCancel} busy={busy}>
      <div
        className={`bg-white rounded-2xl ${width} w-full max-h-[90vh] overflow-y-auto`}
      >
        <div className="p-6">
          <div className="flex justify-between items-start gap-4 mb-4">
            <h2 id={`${id}-title`} className="text-2xl font-bold text-slate-900">{title}</h2>
            {onClose && (
              <button
                type="button"
                data-dismiss
                aria-label="Închide"
                className="-m-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>
          {children}
        </div>
      </div>
    </Dialog>
  );
}
