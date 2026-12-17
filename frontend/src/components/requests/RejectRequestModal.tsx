'use client';

import { CertificateRequestWithCertificate } from '@/types';
import RequestDialog from './RequestDialog';
import { dialogDangerButtonClass, dialogSecondaryButtonClass } from './requestHelpers';

interface RejectRequestModalProps {
  request: CertificateRequestWithCertificate;
  reason: string;
  onReasonChange: (value: string) => void;
  actionLoading: boolean;
  onCancel: () => void;
  onSubmit: () => void;
}

/** Asks for a rejection reason (at least 5 characters) before rejecting a request. */
export default function RejectRequestModal({
  request,
  reason,
  onReasonChange,
  actionLoading,
  onCancel,
  onSubmit,
}: RejectRequestModalProps) {
  return (
    <RequestDialog onCancel={onCancel} busy={actionLoading} id="reject-request" title="Respinge cererea" size="md">
      <p className="text-sm text-slate-600 mb-4">
        Cerere #{request.id} - {request.member_full_name}
      </p>
      <div className="mb-4">
        <label htmlFor="requests-rejectionReason" className="block text-sm font-semibold text-slate-800 mb-2">
          Motivul respingerii *
        </label>
        <textarea
          id="requests-rejectionReason"
          aria-invalid={reason.length > 0 && reason.trim().length < 5}
          aria-describedby="reason-help"
          value={reason}
          onChange={(e) => onReasonChange(e.target.value)}
          className="w-full px-3 py-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-red-500 focus:outline-none"
          rows={4}
          placeholder="Introduceți motivul pentru care respingeți această cerere (minim 5 caractere)"
        />
        <p id="reason-help" className="mt-1 text-sm text-ink-soft">Scrie cel puțin 5 caractere.</p>
      </div>
      <div data-actions className="flex flex-col-reverse gap-3 sm:flex-row">
        <button type="button" data-dismiss disabled={actionLoading} className={dialogSecondaryButtonClass}>
          Anulează
        </button>
        <button
          type="button"
          onClick={onSubmit}
          disabled={actionLoading || reason.trim().length < 5}
          className={dialogDangerButtonClass}
        >
          {actionLoading ? 'Se procesează...' : 'Confirmă respingerea'}
        </button>
      </div>
    </RequestDialog>
  );
}
