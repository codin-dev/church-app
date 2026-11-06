'use client';

import { useState } from 'react';
import { certificateApi } from '@/lib/certificateApi';
import { CertificateRequestWithCertificate } from '@/types';

type Request = CertificateRequestWithCertificate;

/** Confirm dialog state and API call for re-issuing a certificate whose number was cancelled. */
export function useCertificateReissue(onDone: () => Promise<void> | void) {
  const [request, setRequest] = useState<Request | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const open = (target: Request) => {
    setRequest(target);
    setError('');
  };

  const close = () => {
    if (loading) return;
    setRequest(null);
    setError('');
  };

  const submit = async () => {
    const certificateId = request?.certificate?.id;
    if (!certificateId) return;
    setLoading(true);
    setError('');
    try {
      await certificateApi.reissueCertificate(certificateId);
      setRequest(null);
      await onDone();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Adeverința nu a putut fi emisă din nou. Încearcă din nou.');
    } finally {
      setLoading(false);
    }
  };

  return { request, error, loading, open, close, submit };
}
