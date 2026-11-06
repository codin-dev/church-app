'use client';

import { CircleCheck, CircleX, Download, Eye, FilePlus2, RefreshCw, Trash2 } from 'lucide-react';
import { CertificateRequestWithCertificate } from '@/types';
import ActionsMenu from '@/components/ui/ActionsMenu';
import { listThClass } from '@/components/ui/SortableHeader';

type Request = CertificateRequestWithCertificate;

export const CERTIFICATE_TYPES: Record<string, string> = {
  membership: 'Confirmare membru',
  transfer: 'Transfer la altă biserică',
  sunday_school: 'Școală duminicală (cu note)',
  sunday_school_initial: 'Școală duminicală (fără note)',
};

export const getCertificateTypeName = (type: string) => CERTIFICATE_TYPES[type] || type;

const STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: 'În așteptare', className: 'bg-amber-50 border-amber-200 text-amber-800' },
  approved: { label: 'Aprobată', className: 'bg-emerald-50 border-emerald-200 text-emerald-800' },
  rejected: { label: 'Respinsă', className: 'bg-red-50 border-red-200 text-red-700' },
  issued: { label: 'Emisă', className: 'bg-brand-50 border-brand-200 text-brand-ink' },
};

function CancelledNumberBadge({ request }: { request: Request }) {
  if (!request.certificate_registry_cancelled) return null;
  return (
    <span className="inline-flex w-fit whitespace-nowrap rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">
      Nr. anulat
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] || STATUS.issued;
  return <span className={`inline-flex w-fit whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${s.className}`}>{s.label}</span>;
}

const formatShortDate = (value: string) =>
  new Date(value).toLocaleDateString('ro-RO', { day: '2-digit', month: '2-digit', year: 'numeric' });
const formatTime = (value: string) =>
  new Date(value).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' });

interface RequestsListProps {
  requests: Request[];
  canApprove: boolean;
  actionLoading: boolean;
  onPreview: (request: Request) => void;
  onApprove: (request: Request) => void;
  onReject: (request: Request) => void;
  onRegenerate: (request: Request) => void;
  onReissue: (request: Request) => void;
  onDelete: (request: Request) => void;
  onDownloadCertificate: (certificateId: number, certificateNumber: string) => void;
}

/**
 * Phones: applicant, type, status + date, "⋮". Tablet: applicant (type under), status, date.
 * Desktop: separate Tip column and the time next to the date. Row click opens the details.
 */
export default function RequestsList({
  requests, canApprove, actionLoading, onPreview, onApprove, onReject, onRegenerate, onReissue, onDelete, onDownloadCertificate,
}: RequestsListProps) {
  const menu = (request: Request) => {
    const pending = request.status === 'pending';
    const issued = request.status === 'issued' && !!request.certificate?.id;
    return (
      <ActionsMenu
        label={`Acțiuni pentru cererea lui ${request.member_full_name || request.member_id}`}
        items={[
          { label: 'Vezi detalii', icon: Eye, onClick: () => onPreview(request) },
          { label: 'Aprobă', icon: CircleCheck, onClick: () => onApprove(request), disabled: actionLoading, hidden: !(canApprove && pending) },
          { label: 'Respinge', icon: CircleX, onClick: () => onReject(request), disabled: actionLoading, hidden: !(canApprove && pending) },
          {
            label: 'Descarcă adeverința', icon: Download, hidden: !issued,
            onClick: () => onDownloadCertificate(request.certificate!.id, request.certificate!.certificate_number || ''),
          },
          {
            // A cancelled number is never printed again: the certificate is re-issued with a new number instead.
            label: 'Regenerează adeverința', icon: RefreshCw, onClick: () => onRegenerate(request), disabled: actionLoading,
            hidden: !(canApprove && issued) || !!request.certificate_registry_cancelled,
          },
          {
            label: 'Emite din nou cu număr nou', icon: FilePlus2, onClick: () => onReissue(request), disabled: actionLoading,
            hidden: !(canApprove && issued && request.certificate_registry_cancelled),
          },
          { label: 'Șterge cererea', icon: Trash2, danger: true, onClick: () => onDelete(request), disabled: actionLoading, hidden: !canApprove },
        ]}
      />
    );
  };

  const applicant = (request: Request) => (
    <>
      <p className="truncate font-semibold text-ink">{request.member_full_name || `ID: ${request.member_id}`}</p>
      {request.request_source === 'public' && (
        <p className="text-xs font-semibold text-amber-700">Cerere publică · verificați identitatea</p>
      )}
    </>
  );

  const certificateNumber = (request: Request) =>
    request.status === 'issued' && request.certificate?.certificate_number ? `Nr. ${request.certificate.certificate_number}` : null;

  return (
    <>
      <ul className="-my-2 divide-y divide-line sm:hidden">
        {requests.map((request) => (
          <li key={request.id} onClick={() => onPreview(request)} className="flex cursor-pointer items-center gap-2 py-3 active:bg-slate-50">
            <div className="min-w-0 flex-1">
              {applicant(request)}
              <p className="truncate text-sm text-slate-600">{getCertificateTypeName(request.certificate_type)}</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <StatusBadge status={request.status} />
                <span className="text-xs text-slate-500">{formatShortDate(request.requested_at)}</span>
                {certificateNumber(request) && <span className="text-xs text-slate-500">{certificateNumber(request)}</span>}
                <CancelledNumberBadge request={request} />
              </div>
            </div>
            {menu(request)}
          </li>
        ))}
      </ul>

      <table className="hidden w-full table-fixed sm:table">
        <thead className="bg-slate-50">
          <tr>
            <th className={`${listThClass} w-[44%] lg:w-[30%]`}>Solicitant</th>
            <th className={`${listThClass} hidden lg:table-cell lg:w-[26%]`}>Tip</th>
            <th className={`${listThClass} w-[22%] lg:w-[18%]`}>Status</th>
            <th className={`${listThClass} w-[22%] lg:w-[18%]`}>Data cererii</th>
            <th className={`${listThClass} w-[12%] lg:w-[8%]`}><span className="sr-only">Acțiuni</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {requests.map((request) => (
            <tr key={request.id} onClick={() => onPreview(request)} className="cursor-pointer hover:bg-slate-50">
              <td className="px-4 py-3">
                {applicant(request)}
                <p className="truncate text-xs text-slate-500 lg:hidden">{getCertificateTypeName(request.certificate_type)}</p>
              </td>
              <td className="hidden px-4 py-3 text-sm text-slate-700 lg:table-cell">{getCertificateTypeName(request.certificate_type)}</td>
              <td className="px-4 py-3">
                <StatusBadge status={request.status} />
                {certificateNumber(request) && <p className="mt-1 text-xs text-slate-500">{certificateNumber(request)}</p>}
                <div className="mt-1"><CancelledNumberBadge request={request} /></div>
              </td>
              <td className="px-4 py-3 text-sm text-slate-700">
                {formatShortDate(request.requested_at)}
                <span className="hidden text-slate-500 lg:inline">, {formatTime(request.requested_at)}</span>
              </td>
              <td className="px-2 py-1.5">
                <div className="flex justify-end">{menu(request)}</div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
