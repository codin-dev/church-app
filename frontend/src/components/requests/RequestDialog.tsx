'use client';

import { X } from 'lucide-react';

interface RequestDialogProps {
  id: string;
  title: React.ReactNode;
  size?: 'md' | 'lg' | 'xl';
  /** Shows a close (✕) button in the header when set */
  onClose?: () => void;
  children: React.ReactNode;
}

/** Overlay + rounded card shared by the certificate request dialogs. */
export default function RequestDialog({ id, title, size = 'lg', onClose, children }: RequestDialogProps) {
  const width = size === 'md' ? 'max-w-md' : size === 'xl' ? 'max-w-4xl' : 'max-w-2xl';
  return (
    <div className="fixed inset-0 bg-slate-950/50 flex items-center justify-center z-50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className={`bg-white rounded-2xl ${width} w-full max-h-[90vh] overflow-y-auto`}
      >
        <div className="p-6">
          <div className="flex justify-between items-start gap-4 mb-4">
            <h2 id={`${id}-title`} className="text-2xl font-bold text-slate-900">{title}</h2>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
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
    </div>
  );
}
