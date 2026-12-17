'use client';

import { CertificateRequestWithCertificate } from '@/types';
import RequestDialog from './RequestDialog';
import { dialogPrimaryButtonClass, dialogSecondaryButtonClass } from './requestHelpers';

interface ReissueCertificateModalProps {
  request: CertificateRequestWithCertificate;
  error: string;
  loading: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Confirms re-issuing a certificate whose number was cancelled; the old number stays cancelled. */
export default function ReissueCertificateModal({ request, error, loading, onCancel, onConfirm }: ReissueCertificateModalProps) {
  const oldNumber = request.certificate?.certificate_number;
  return (
    <RequestDialog onCancel={onCancel} busy={loading} id="reissue-certificate" title="Emite din nou cu număr nou" size="md">
      <p className="mb-2 text-base text-slate-800">
        Adeverința va primi un număr nou. Numărul vechi rămâne anulat în registru.
      </p>
      <p className="mb-4 text-sm text-slate-600">
        {request.member_full_name}{oldNumber ? ` · numărul anulat: Nr. ${oldNumber}` : ''}
      </p>
      {error && (
        <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-base text-red-700">
          {error}
        </p>
      )}
      <div data-actions className="flex flex-col-reverse gap-3 sm:flex-row">
        <button type="button" data-dismiss disabled={loading} className={dialogSecondaryButtonClass}>
          Renunță
        </button>
        <button type="button" onClick={onConfirm} disabled={loading} className={dialogPrimaryButtonClass}>
          {loading ? 'Se procesează...' : 'Emite din nou'}
        </button>
      </div>
    </RequestDialog>
  );
}
