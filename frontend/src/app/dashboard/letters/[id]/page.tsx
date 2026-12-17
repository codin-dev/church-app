'use client';

import { confirmAction } from '@/components/feedback/feedback';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Ban, Download, RefreshCw, Stamp, Trash2 } from 'lucide-react';
import { primaryButtonClass } from '@/components/ui/ListPageHeader';
import CertificatePaper, { paperTitleClass } from '@/components/certificates/CertificatePaper';
import LetterStateBadge from '@/components/letters/LetterStateBadge';
import ConfidentialBadge from '@/components/letters/ConfidentialBadge';
import LetterReadersSection from '@/components/letters/LetterReadersSection';
import LetterReadsSection from '@/components/letters/LetterReadsSection';
import LetterDraftEditor, { RecipientBlock, draftProblems } from '@/components/letters/LetterDraftEditor';
import IssueLetterDialog from '@/components/letters/IssueLetterDialog';
import { previewBodyClass, secondaryButtonClass } from '@/components/templates/templatePreview';
import { useAuth } from '@/contexts/AuthContext';
import { letterApi, type ConfidentialAccess, type LetterWithHeader } from '@/lib/letterApi';
import { registryApi } from '@/lib/api/registry';
import { useLeaderWords } from '@/hooks/useLeaderWords';

/** One letter: an editable draft with "Emite scrisoarea", or the issued letter with its PDF and corrections. */
export default function LetterPage() {
  const leader = useLeaderWords();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { hasPermission } = useAuth();
  const canIssueLetters = hasPermission('issue_letters');
  const canCancel = hasPermission('cancel_registry_numbers');
  const [confidentialAccess, setConfidentialAccess] = useState<ConfidentialAccess>('none');
  const [letter, setLetter] = useState<LetterWithHeader | null>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmIssue, setConfirmIssue] = useState(false);
  const [cancelReason, setCancelReason] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await letterApi.get(Number(id));
      if (response.success && response.data) setLetter(response.data);
      else setLoadError(response.message || 'Scrisoarea nu a fost găsită.');
    } catch (e: unknown) {
      setLoadError(e instanceof Error ? e.message : 'Scrisoarea nu a putut fi încărcată.');
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    letterApi.access().then(r => r.data && setConfidentialAccess(r.data.confidential)).catch(() => undefined);
  }, []);
  const onSaveState = useCallback((pending: boolean) => setSaving(pending), []);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Acțiunea nu a reușit.');
    } finally {
      setBusy(false);
    }
  };

  if (loadError) return <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{loadError}</p>;
  if (!letter) {
    return <div className="py-16 text-center"><div className="mx-auto h-8 w-8 animate-spin rounded-full border-b-2 border-brand"></div></div>;
  }

  // A confidential letter is written only by pastors; the people they allow only read it
  const canIssue = canIssueLetters && (!letter.isConfidential || confidentialAccess === 'full');
  const isDraft = letter.state === 'draft';
  const problems = isDraft ? draftProblems(letter) : [];

  const issue = () => run(async () => {
    try {
      const response = await letterApi.issue(letter.id);
      if (!response.success || !response.data) throw new Error(response.message || 'Scrisoarea nu a putut fi emisă.');
      await load();
    } finally {
      // Closed on a failure too, so the reason shows on the page
      setConfirmIssue(false);
    }
  });
  const removeDraft = async () => {
    if (!await confirmAction('Ștergi ciorna?', 'Ciorna nu are număr de înregistrare. Registrul rămâne neschimbat.', 'Șterge ciorna', true)) return;
    run(async () => {
      const response = await letterApi.remove(letter.id);
      if (!response.success) throw new Error(response.message || 'Ciorna nu a putut fi ștearsă.');
      router.push('/dashboard/letters');
    });
  };
  const cancelNumber = () => run(async () => {
    if (!letter.registryEntryId || !cancelReason?.trim()) throw new Error('Scrie motivul anulării.');
    await registryApi.cancel(letter.registryEntryId, cancelReason.trim());
    setCancelReason(null);
    await load();
  });
  const reissue = () => run(async () => {
    const response = await letterApi.reissue(letter.id);
    if (!response.success || !response.data) throw new Error(response.message || 'Nu s-a putut pregăti scrisoarea nouă.');
    router.push(`/dashboard/letters/${response.data.id}`);
  });

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/dashboard/letters" className="mb-4 inline-flex min-h-10 items-center gap-1.5 text-brand-ink hover:underline">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Înapoi la scrisori
      </Link>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="font-serif text-2xl font-semibold text-slate-900 sm:text-3xl">{letter.letterTypeName}</h1>
        <LetterStateBadge state={letter.state} />
        {letter.isConfidential && <ConfidentialBadge />}
      </div>
      {letter.replacesLetterId && (
        <p className="mb-4 text-sm text-slate-600">
          Înlocuiește{' '}
          <Link href={`/dashboard/letters/${letter.replacesLetterId}`} className="font-medium text-brand-ink underline">scrisoarea anulată</Link>.
        </p>
      )}

      {isDraft ? (
        canIssue ? (
          <LetterDraftEditor letter={letter} onSaved={setLetter} onSaveStateChange={onSaveState} />
        ) : (
          <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-slate-700">
            {letter.isConfidential ? `Ciorna unei scrisori confidențiale o modifică doar ${leader.thePlural}.` : 'Ciorna poate fi modificată doar de cine emite scrisori.'}
          </p>
        )
      ) : (
        <CertificatePaper
          churchName={letter.header.churchName}
          churchAddress={letter.header.churchAddress}
          numberLine={letter.letterNumber ?? ''}
          beforeTitle={<RecipientBlock name={letter.recipientName} address={letter.recipientAddress} />}
          title={<p className={paperTitleClass}>{letter.title}</p>}
          pastorName={letter.signPastor ? letter.header.pastorName : null}
          secretaryName={letter.signSecretary ? letter.header.secretaryName : null}
          showStamp={letter.showStamp}
        >
          <div className={previewBodyClass} dangerouslySetInnerHTML={{ __html: letter.bodyHtml }} />
        </CertificatePaper>
      )}

      {letter.isConfidential && confidentialAccess === 'full' && (
        <>
          <LetterReadersSection letterId={letter.id} issued={!isDraft} />
          <LetterReadsSection letterId={letter.id} />
        </>
      )}

      {cancelReason !== null && (
        <div className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4">
          <label htmlFor="cancel-reason" className="mb-2 block font-medium text-red-900">De ce anulezi {letter.letterNumber}?</label>
          <textarea id="cancel-reason" rows={2} maxLength={500} value={cancelReason} onChange={e => setCancelReason(e.target.value)}
            placeholder="Greșeală în text, scrisoare emisă de două ori…" className="w-full rounded-xl border border-red-200 bg-white px-3 py-2" />
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" onClick={cancelNumber} disabled={busy} className={`${secondaryButtonClass} border-red-300 text-red-800`}>
              <Ban className="h-4 w-4" aria-hidden="true" /> Anulează numărul
            </button>
            <button type="button" onClick={() => setCancelReason(null)} className={secondaryButtonClass}>Renunță</button>
          </div>
        </div>
      )}

      {isDraft && canIssue && problems.length > 0 && (
        <ul className="mt-5 space-y-1 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" aria-label="Ce lipsește">
          {problems.map(p => <li key={p}>{p}</li>)}
        </ul>
      )}
      {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      <div className="sticky bottom-0 z-30 -mx-4 mt-6 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-t-2xl">
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
          {isDraft && canIssue && (
            <>
              <button type="button" onClick={removeDraft} disabled={busy} className={`${secondaryButtonClass} text-red-700 sm:mr-auto`}>
                <Trash2 className="h-4 w-4" aria-hidden="true" /> Șterge ciorna
              </button>
              <button type="button" onClick={() => setConfirmIssue(true)} disabled={busy || saving || problems.length > 0}
                title={problems[0]} className={`${primaryButtonClass} disabled:opacity-50`}>
                <Stamp className="h-5 w-5" aria-hidden="true" /> Emite scrisoarea
              </button>
            </>
          )}
          {!isDraft && (
            <>
              {letter.state === 'issued' && canCancel && (!letter.isConfidential || confidentialAccess === 'full') && cancelReason === null && (
                <button type="button" onClick={() => setCancelReason('')} className={`${secondaryButtonClass} sm:mr-auto`}>
                  <Ban className="h-4 w-4" aria-hidden="true" /> Anulează numărul
                </button>
              )}
              {letter.state === 'cancelled' && letter.replacedById && (
                <Link href={`/dashboard/letters/${letter.replacedById}`} className={`${secondaryButtonClass} sm:mr-auto`}>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" /> Vezi scrisoarea corectată
                </Link>
              )}
              {letter.state === 'cancelled' && !letter.replacedById && canIssue && (
                <button type="button" onClick={reissue} disabled={busy} className={`${secondaryButtonClass} sm:mr-auto`}>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" /> Emite din nou, corectată
                </button>
              )}
              <button type="button" onClick={() => run(() => letterApi.downloadPdf(letter))} disabled={busy} className={primaryButtonClass}>
                <Download className="h-5 w-5" aria-hidden="true" /> Descarcă PDF
              </button>
            </>
          )}
        </div>
      </div>

      {confirmIssue && (
        <IssueLetterDialog recipientName={letter.recipientName} issuing={busy} onConfirm={issue} onCancel={() => setConfirmIssue(false)} />
      )}
    </div>
  );
}
