'use client';

import { notify } from '@/components/feedback/feedback';
import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { certificateApi } from '@/lib/certificateApi';
import { CertificateRequestWithCertificate } from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import ListPageHeader, { listCardClass, primaryButtonClass } from '@/components/ui/ListPageHeader';
import RequestsList from '@/components/requests/RequestsList';
import RequestPreviewModal from '@/components/requests/RequestPreviewModal';
import ApproveRequestModal from '@/components/requests/ApproveRequestModal';
import RejectRequestModal from '@/components/requests/RejectRequestModal';
import ReissueCertificateModal from '@/components/requests/ReissueCertificateModal';
import { useCertificateRequestActions } from '@/hooks/useCertificateRequestActions';
import { useCertificateReissue } from '@/hooks/useCertificateReissue';
import { CERTIFICATE_STAFF_PERMISSIONS, hasAnyPermission } from '@/lib/access';
import { useYearFilter } from '@/hooks/useYearFilter';
import YearPicker from '@/components/ui/YearPicker';
import CertificateTypeFilter, { ALL_CERTIFICATE_TYPES } from '@/components/requests/CertificateTypeFilter';

const requestedAt = (request: CertificateRequestWithCertificate) => request.requested_at;

export default function CertificateRequestsPage() {
  const params = useSearchParams();
  return (
    <CertificateRequestsList
      key={params.toString()}
      memberId={params.get('memberId')}
      initialPending={params.get('status') === 'pending'}
      initialAllYears={params.get('year') === 'all'}
    />
  );
}

function CertificateRequestsList({ memberId, initialPending, initialAllYears }: {
  memberId: string | null;
  initialPending: boolean;
  initialAllYears: boolean;
}) {
  const { hasPermission } = useAuth();
  const [requests, setRequests] = useState<CertificateRequestWithCertificate[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'issued'>(initialPending ? 'pending' : 'all');
  const [typeFilter, setTypeFilter] = useState(ALL_CERTIFICATE_TYPES);

  const canSeeAllRequests = hasAnyPermission(hasPermission, CERTIFICATE_STAFF_PERMISSIONS);
  // Approve, reject, regenerate, re-issue and delete all need this on the server; issuing alone only lists requests
  const canApprove = hasPermission('approve_certificates');

  useEffect(() => {
    loadRequests();
  }, [filter]);

  const loadRequests = async () => {
    setLoading(true);
    try {
      const status = filter === 'all' ? undefined : filter;
      const response = await certificateApi.getAllRequestsWithCertificates({ status });
      if (response.success && response.data) {
        setRequests(response.data);
      }
    } catch (error) {
      console.error('Failed to load certificate requests:', error);
    } finally {
      setLoading(false);
    }
  };

  const actions = useCertificateRequestActions(loadRequests);
  const { selectedRequest, actionLoading, preview, approve, reject } = actions;
  const reissue = useCertificateReissue(loadRequests);

  const handleDownloadCertificate = async (certificateId: number, certificateNumber: string) => {
    try {
      const filename = `adeverinta_${certificateNumber || certificateId}.pdf`;
      await certificateApi.downloadCertificate(certificateId, filename);
    } catch (error: any) {
      console.error('Download failed:', error);
      notify.error(error.message || 'Eroare la descărcarea adeverinței');
    }
  };

  const handleDownloadRequest = async (requestId: number, certificateType: string) => {
    try {
      const filename = `cerere_${certificateType}_${requestId}.pdf`;
      await certificateApi.downloadRequest(requestId, filename);
    } catch (error: any) {
      console.error('Download failed:', error);
      notify.error(error.message || 'Eroare la descărcarea cererii');
    }
  };

  const FILTERS: { id: typeof filter; label: string }[] = [
    { id: 'all', label: 'Toate' },
    { id: 'pending', label: 'În așteptare' },
    { id: 'approved', label: 'Aprobate' },
    { id: 'rejected', label: 'Respinse' },
    { id: 'issued', label: 'Emise' },
  ];
  const memberRequests = requests.filter(request => !memberId || request.member_id === parseInt(memberId));
  const yearFilter = useYearFilter(memberRequests, requestedAt, initialAllYears);
  const typeCounts: Record<string, number> = {};
  for (const request of yearFilter.visibleItems) {
    typeCounts[request.certificate_type] = (typeCounts[request.certificate_type] ?? 0) + 1;
  }
  const visibleRequests = typeFilter === ALL_CERTIFICATE_TYPES
    ? yearFilter.visibleItems
    : yearFilter.visibleItems.filter(request => request.certificate_type === typeFilter);

  return (
    <div>
      <ListPageHeader
        title={canSeeAllRequests ? 'Cereri adeverințe' : 'Adeverințele mele'}
        subtitle={canSeeAllRequests ? 'Toate cererile de adeverințe' : 'Cererile tale de adeverințe'}
        actions={
          <Link href="/dashboard/certificates/request" className={primaryButtonClass}>
            <Plus className="h-5 w-5" aria-hidden="true" />
            Solicită adeverință
          </Link>
        }
      />

      <div className="mb-4">
        <YearPicker
          allowAll
          years={yearFilter.years}
          currentYear={yearFilter.currentYear}
          selectedYear={yearFilter.selectedYear}
          onSelect={yearFilter.setSelectedYear}
        />
      </div>

      {/* Status filter — scrolls sideways on phones */}
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:mb-6 sm:flex-wrap sm:px-0">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            aria-pressed={filter === f.id}
            className={`min-h-12 shrink-0 whitespace-nowrap rounded-xl border px-4 py-2 ${
              filter === f.id ? 'bg-brand text-white border-brand' : 'bg-surface text-slate-700 border-line-strong hover:bg-slate-50'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="mb-4 sm:mb-6">
        <CertificateTypeFilter
          value={typeFilter}
          onChange={setTypeFilter}
          counts={typeCounts}
          total={yearFilter.visibleItems.length}
        />
      </div>

      <div className={listCardClass}>
        {loading ? (
          <div className="text-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand mx-auto"></div>
          </div>
        ) : visibleRequests.length === 0 ? (
          <div className="py-8 text-center text-slate-600">
            <p>Nu există cereri</p>
            {typeFilter !== ALL_CERTIFICATE_TYPES && (
              <button
                type="button"
                onClick={() => setTypeFilter(ALL_CERTIFICATE_TYPES)}
                className="mt-2 min-h-11 font-semibold text-brand-ink underline underline-offset-4 hover:text-brand-deep"
              >
                Arată toate tipurile
              </button>
            )}
          </div>
        ) : (
          <RequestsList
            requests={visibleRequests}
            canApprove={canApprove}
            actionLoading={actionLoading}
            onPreview={actions.openPreview}
            onApprove={actions.openApprove}
            onReject={actions.openReject}
            onRegenerate={actions.openRegenerate}
            onReissue={reissue.open}
            onDelete={actions.deleteRequest}
            onDownloadCertificate={handleDownloadCertificate}
          />
        )}
      </div>

      {preview.open && selectedRequest && (
        <RequestPreviewModal
          request={selectedRequest}
          canApprove={canApprove}
          actionLoading={actionLoading}
          onClose={preview.close}
          onApprove={() => actions.openApprove(selectedRequest)}
          onReject={() => {
            preview.close();
            actions.openReject(selectedRequest);
          }}
          onRegenerate={() => {
            preview.close();
            actions.openRegenerate(selectedRequest);
          }}
          onReissue={() => {
            preview.close();
            reissue.open(selectedRequest);
          }}
          onDelete={() => actions.deleteRequest(selectedRequest)}
          onDownloadRequest={() => handleDownloadRequest(selectedRequest.id, selectedRequest.certificate_type)}
        />
      )}

      {approve.open && selectedRequest && (
        <ApproveRequestModal
          request={selectedRequest}
          isRegenerating={approve.isRegenerating}
          certificateNumber={approve.certificateNumber}
          data={approve.editableData}
          onDataChange={approve.setEditableData}
          confirmPublicApplicant={approve.confirmPublicApplicant}
          onConfirmPublicApplicantChange={approve.setConfirmPublicApplicant}
          actionLoading={actionLoading}
          onCancel={approve.close}
          onSubmit={approve.submit}
        />
      )}

      {reissue.request && (
        <ReissueCertificateModal
          request={reissue.request}
          error={reissue.error}
          loading={reissue.loading}
          onCancel={reissue.close}
          onConfirm={reissue.submit}
        />
      )}

      {reject.open && selectedRequest && (
        <RejectRequestModal
          request={selectedRequest}
          reason={reject.reason}
          onReasonChange={reject.setReason}
          actionLoading={actionLoading}
          onCancel={reject.close}
          onSubmit={reject.submit}
        />
      )}
    </div>
  );
}
