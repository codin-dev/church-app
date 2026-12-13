'use client';

import ContactMenu from '@/components/ui/ContactMenu';
import { Download } from 'lucide-react';
import { CertificateRequestWithCertificate } from '@/types';
import { getCertificateTypeName } from './RequestsList';
import RequestDialog from './RequestDialog';
import {
  dialogDangerButtonClass,
  dialogPrimaryButtonClass,
  dialogSecondaryButtonClass,
  formatRequestDate,
  parseNotes,
} from './requestHelpers';

interface RequestPreviewModalProps {
  request: CertificateRequestWithCertificate;
  canApprove: boolean;
  actionLoading: boolean;
  onClose: () => void;
  onApprove: () => void;
  onReject: () => void;
  onRegenerate: () => void;
  onReissue: () => void;
  onDelete: () => void;
  onDownloadRequest: () => void;
}

/** A tappable e-mail or phone (write / call / copy), or "N/A" when there is none */
function contactOrNA(kind: 'email' | 'phone', value: string | null | undefined) {
  return value?.trim() ? <ContactMenu kind={kind} value={value} /> : 'N/A';
}

function InfoItem({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <span className="text-slate-600">{label}</span>
      <div className="break-words font-medium">{value}</div>
    </div>
  );
}

function ExtraData({ notes }: { notes: string | null }) {
  const data = parseNotes(notes);
  if (!data) return null;

  return (
    <div className="mt-3 pt-3 border-t border-brand-200 space-y-2">
      <span className="text-slate-600 font-semibold">Date suplimentare:</span>
      {data.transferToChurch && <InfoItem label="Biserica de transfer:" value={data.transferToChurch} />}
      {data.childName && <InfoItem label="Numele copilului:" value={data.childName} />}
      {data.schoolName && <InfoItem label="Școală:" value={data.schoolName} />}
      {data.className && <InfoItem label="Clasa:" value={data.className} />}
      {Array.isArray(data.siblings) && data.siblings.length > 0 && (
        <InfoItem label="Cerut împreună cu:" value={data.siblings.filter((name: unknown) => typeof name === 'string').join(', ')} />
      )}
      {data.grades && Array.isArray(data.grades) && (
        <div>
          <span className="text-slate-600">Note:</span>
          <table className="mt-1 w-full text-sm">
            <thead>
              <tr className="bg-brand-100">
                <th className="px-2 py-1 text-left">Data</th>
                <th className="px-2 py-1 text-left">Nota</th>
              </tr>
            </thead>
            <tbody>
              {data.grades.map((grade: any, idx: number) => (
                <tr key={idx}>
                  <td className="px-2 py-1">{grade.date}</td>
                  <td className="px-2 py-1 font-medium">{grade.grade}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Request details, request PDF download and the admin actions for one request. */
export default function RequestPreviewModal({
  request,
  canApprove,
  actionLoading,
  onClose,
  onApprove,
  onReject,
  onRegenerate,
  onReissue,
  onDelete,
  onDownloadRequest,
}: RequestPreviewModalProps) {
  const isPublic = request.request_source === 'public';
  const certificateNumber = request.status === 'issued' ? request.certificate?.certificate_number : undefined;

  return (
    <RequestDialog
      id="request-preview"
      onClose={onClose}
      title={
        <>
          Detalii cerere
          {certificateNumber && <span className="ml-2 text-brand-ink">Nr. {certificateNumber}</span>}
        </>
      }
    >
      <div className="space-y-4">
        <div className="bg-slate-50 p-4 rounded-xl">
          <h3 className="font-semibold text-slate-900 mb-2">
            {isPublic ? 'Solicitant și contact' : 'Informații membru'}
          </h3>
          <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <InfoItem label="Nume:" value={request.member_full_name} />
            <InfoItem
              label="Email:"
              value={contactOrNA('email', isPublic && request.applicant_contact_method === 'email'
                ? request.applicant_contact
                : request.member_email)}
            />
            <InfoItem
              label="Telefon:"
              value={contactOrNA('phone', isPublic && request.applicant_contact_method === 'phone'
                ? request.applicant_contact
                : request.member_phone_number)}
            />
            {!isPublic && (
              <>
                <InfoItem label="Data nașterii:" value={request.member_birth_date || 'N/A'} />
                <InfoItem label="Membru din:" value={request.member_since || 'N/A'} />
                <InfoItem label="Botez:" value={request.member_baptism_date || 'N/A'} />
              </>
            )}
          </div>
          {isPublic && (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-medium leading-5 text-amber-900">
              Verificarea codului confirmă doar accesul la contact. Confirmați relația cu familia înainte de emiterea adeverinței.
            </p>
          )}
        </div>

        <div className="bg-brand-50 p-4 rounded-xl">
          <h3 className="font-semibold text-slate-900 mb-2">Detalii cerere</h3>
          <div className="space-y-2 text-sm">
            <InfoItem label="Tip adeverință:" value={getCertificateTypeName(request.certificate_type)} />
            <InfoItem label="Status:" value={request.status} />
            <InfoItem label="Data cererii:" value={formatRequestDate(request.requested_at)} />
            <ExtraData notes={request.notes} />
          </div>
        </div>

        {request.status === 'rejected' && request.rejection_reason && (
          <div className="bg-red-50 p-4 rounded-xl">
            <h3 className="font-semibold text-red-900 mb-2">Motivul respingerii</h3>
            <p className="text-sm text-red-800">{request.rejection_reason}</p>
          </div>
        )}

        {request.request_file_path && (
          <div className="flex flex-col gap-3 bg-orange-50 p-4 rounded-xl border border-orange-200 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-semibold text-orange-900 mb-1">Cerere PDF</h3>
              <p className="text-sm text-orange-700">Documentul cererii tale originale</p>
            </div>
            <button type="button" onClick={onDownloadRequest} className={`${dialogSecondaryButtonClass} sm:flex-none`}>
              <Download className="h-5 w-5" aria-hidden="true" />
              Descarcă cererea
            </button>
          </div>
        )}
      </div>

      {canApprove && request.status === 'pending' && (
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <button type="button" onClick={onApprove} disabled={actionLoading} className={dialogPrimaryButtonClass}>
            {actionLoading ? 'Se procesează...' : 'Aprobă și emite PDF'}
          </button>
          <button type="button" onClick={onReject} disabled={actionLoading} className={dialogDangerButtonClass}>
            Respinge
          </button>
        </div>
      )}

      {canApprove && request.status === 'issued' && request.certificate?.id && (
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          {request.certificate_registry_cancelled ? (
            <>
              <p className="text-base text-red-700 sm:self-center">Numărul acestei adeverințe a fost anulat.</p>
              <button type="button" onClick={onReissue} disabled={actionLoading} className={dialogPrimaryButtonClass}>
                Emite din nou cu număr nou
              </button>
            </>
          ) : (
            <button type="button" onClick={onRegenerate} disabled={actionLoading} className={dialogPrimaryButtonClass}>
              Regenerează adeverința
            </button>
          )}
          <button type="button" onClick={onDelete} disabled={actionLoading} className={dialogDangerButtonClass}>
            Șterge cererea și adeverința
          </button>
        </div>
      )}

      {canApprove && request.status !== 'issued' && (
        <div className="mt-6 flex">
          <button type="button" onClick={onDelete} disabled={actionLoading} className={dialogDangerButtonClass}>
            Șterge cererea
          </button>
        </div>
      )}
    </RequestDialog>
  );
}
