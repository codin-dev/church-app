'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { FileText, Plus } from 'lucide-react';
import { documentApi, type Document } from '@/lib/documentApi';
import { certificateApi } from '@/lib/certificateApi';
import { formatDay } from '@/lib/memberStatusChange';
import type { IssuedCertificate } from '@/types';

const linkButton =
  'inline-flex min-h-12 items-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50';

function useList<T>(load: () => Promise<T[]>, key: number) {
  const [items, setItems] = useState<T[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    load().then(list => { if (!cancelled) setItems(list); }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { items, failed };
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-xl font-semibold">{title}</h2>
      {children}
    </div>
  );
}

/** The latest documents of the member; uploading and the full list stay on the documents page */
export function MemberDocumentsPanel({ memberId }: { memberId: number }) {
  const { items, failed } = useList<Document>(async () => (await documentApi.getMemberDocuments(memberId)).data ?? [], memberId);
  return (
    <Panel title="Documente">
      {failed && <p className="text-slate-500">Nu am putut încărca documentele.</p>}
      {!failed && items === null && <p className="text-slate-500">Se încarcă…</p>}
      {items && items.length === 0 && <p className="text-slate-500">Niciun document încărcat.</p>}
      {items && items.length > 0 && (
        <ul className="mb-4 divide-y divide-line">
          {items.slice(0, 5).map(doc => (
            <li key={doc.id} className="flex items-center justify-between gap-3 py-3">
              <span className="flex min-w-0 items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                <span className="truncate">{doc.original_name}</span>
              </span>
              <span className="shrink-0 text-sm text-slate-600">{formatDay(doc.uploaded_at)}</span>
            </li>
          ))}
        </ul>
      )}
      <Link href={`/dashboard/members/${memberId}/documents`} className={`${linkButton} mt-2`}>
        {items && items.length > 5 ? `Vezi toate cele ${items.length} documente` : 'Deschide documentele'}
      </Link>
    </Panel>
  );
}

/** Certificates issued for the member, with the way to ask for a new one */
export function MemberCertificatesPanel({ memberId, canRequest }: { memberId: number; canRequest: boolean }) {
  const { items, failed } = useList<IssuedCertificate>(
    async () => (await certificateApi.getMemberIssuedCertificates(memberId)).data ?? [], memberId);
  return (
    <Panel title="Adeverințe">
      {failed && <p className="text-slate-500">Nu am putut încărca adeverințele.</p>}
      {!failed && items === null && <p className="text-slate-500">Se încarcă…</p>}
      {items && items.length === 0 && <p className="text-slate-500">Nicio adeverință eliberată.</p>}
      {items && items.length > 0 && (
        <ul className="mb-4 divide-y divide-line">
          {items.map(cert => (
            <li key={cert.id} className="flex justify-between gap-3 py-3">
              <span>Adeverință{cert.certificate_number ? ` nr. ${cert.certificate_number}` : ''}</span>
              <span className="text-sm text-slate-600">{formatDay(cert.issued_at)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {canRequest && (
          <Link href={`/dashboard/certificates/request?memberId=${memberId}`} className={linkButton}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Solicită adeverință
          </Link>
        )}
        <Link href={`/dashboard/requests?memberId=${memberId}`} className={linkButton}>Vezi cererile</Link>
      </div>
    </Panel>
  );
}
