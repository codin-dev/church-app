'use client';

import { confirmAction, notify } from '@/components/feedback/feedback';
import { useState } from 'react';
import { certificateApi } from '@/lib/certificateApi';
import { CertificateRequestWithCertificate } from '@/types';
import { parseNotes, RequestExtraData } from '@/components/requests/requestHelpers';

type Request = CertificateRequestWithCertificate;

/** Dialog state and API calls for previewing, approving, regenerating, rejecting and deleting requests. */
export function useCertificateRequestActions(reload: () => Promise<void> | void) {
  const [selectedRequest, setSelectedRequest] = useState<Request | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [showApproveModal, setShowApproveModal] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  // Read-only: the number the certificate will get (approve) or keeps (regenerate)
  const [certificateNumber, setCertificateNumber] = useState('');
  const [confirmPublicApplicant, setConfirmPublicApplicant] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  // Editable fields for approval
  const [editableData, setEditableData] = useState<RequestExtraData>({});

  // The certificate date comes from the document registry, so an old stored date is not editable.
  const initEditableData = (request: Request) => {
    const { certificateDate: _ignored, ...rest } = parseNotes(request.notes) || {};
    setEditableData(rest);
  };

  const openPreview = (request: Request) => {
    setSelectedRequest(request);
    setShowPreviewModal(true);
  };

  const openApprove = async (request: Request) => {
    setSelectedRequest(request);
    setIsRegenerating(false);
    setConfirmPublicApplicant(false);
    setActionLoading(true);
    try {
      // Fetch the next certificate number
      const response = await certificateApi.getNextCertificateNumber(request.id);
      if (response.success && response.data) {
        setCertificateNumber(response.data.nextNumber);
        initEditableData(request);
        setShowApproveModal(true);
      }
    } catch (error) {
      console.error('Failed to fetch next certificate number:', error);
      notify.error('Eroare la încărcarea numărului adeverinței');
    } finally {
      setActionLoading(false);
    }
  };

  const openRegenerate = (request: Request) => {
    setSelectedRequest(request);
    setIsRegenerating(true);
    setCertificateNumber(request.certificate?.certificate_number || '');
    initEditableData(request);
    setShowApproveModal(true);
  };

  const submitApprove = async () => {
    if (!selectedRequest) return;
    if (!isRegenerating && selectedRequest.request_source === 'public' && !confirmPublicApplicant) {
      notify.error('Confirmați verificarea manuală a identității solicitantului.');
      return;
    }
    setActionLoading(true);
    try {
      const response = isRegenerating
        ? await certificateApi.regenerateRequest(selectedRequest.id, editableData)
        : await certificateApi.approveRequest(selectedRequest.id, editableData, confirmPublicApplicant);
      if (response.success) {
        notify.success(isRegenerating
          ? 'Adeverință regenerată cu succes!'
          : 'Cerere aprobată și adeverință emisă cu succes!');
        setShowApproveModal(false);
        setShowPreviewModal(false);
        setIsRegenerating(false);
        reload();
      }
    } catch (error) {
      notify.error(isRegenerating ? 'Eroare la regenerare' : 'Eroare la aprobare');
    } finally {
      setActionLoading(false);
    }
  };

  const openReject = (request: Request) => {
    setSelectedRequest(request);
    setRejectionReason('');
    setShowRejectModal(true);
  };

  const submitReject = async () => {
    if (!selectedRequest) return;
    if (!rejectionReason.trim() || rejectionReason.trim().length < 5) {
      notify.error('Motivul respingerii trebuie să conțină cel puțin 5 caractere');
      return;
    }

    setActionLoading(true);
    try {
      const response = await certificateApi.rejectRequest(selectedRequest.id, rejectionReason);
      if (response.success) {
        notify.success('Cerere respinsă cu succes');
        setShowRejectModal(false);
        setShowPreviewModal(false);
        reload();
      }
    } catch (error) {
      notify.error('Eroare la respingere');
    } finally {
      setActionLoading(false);
    }
  };

  const deleteRequest = async (request: Request) => {
    const includesCertificate = request.status === 'issued' && request.certificate;
    if (!await confirmAction(
      includesCertificate ? 'Ștergi cererea și adeverința emisă?' : 'Ștergi cererea?',
      includesCertificate ? 'După ștergere, nu mai poți recupera cele două documente.' : 'După ștergere, nu o mai poți recupera.',
      includesCertificate ? 'Șterge ambele documente' : 'Șterge cererea',
      true,
    )) return;

    setActionLoading(true);
    try {
      const response = await certificateApi.deleteRequest(request.id);
      if (response.success) {
        notify.success(includesCertificate
          ? 'Cererea și adeverința au fost șterse cu succes'
          : 'Cererea a fost ștearsă cu succes');
        setShowPreviewModal(false);
        setSelectedRequest(null);
        await reload();
      }
    } catch (error: any) {
      notify.error(error.message || 'Eroare la ștergerea cererii');
    } finally {
      setActionLoading(false);
    }
  };

  return {
    selectedRequest,
    actionLoading,
    preview: { open: showPreviewModal, close: () => setShowPreviewModal(false) },
    approve: {
      open: showApproveModal,
      close: () => setShowApproveModal(false),
      isRegenerating,
      certificateNumber,
      editableData,
      setEditableData,
      confirmPublicApplicant,
      setConfirmPublicApplicant,
      submit: submitApprove,
    },
    reject: {
      open: showRejectModal,
      close: () => setShowRejectModal(false),
      reason: rejectionReason,
      setReason: setRejectionReason,
      submit: submitReject,
    },
    openPreview,
    openApprove,
    openRegenerate,
    openReject,
    deleteRequest,
  };
}
