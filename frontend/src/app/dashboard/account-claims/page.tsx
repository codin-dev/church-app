'use client';

import { confirmAction } from '@/components/feedback/feedback';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { accountClaimReviewApi } from '@/lib/accountClaimReviewApi';
import { channelLabel, formatRequestedAt, loginLabel, otherContacts, type PendingClaim } from '@/lib/accountClaims';

export default function AccountClaimsPage() {
  const [claims, setClaims] = useState<PendingClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    accountClaimReviewApi.listPending()
      .then(response => setClaims(response.data ?? []))
      .catch(e => setError(e instanceof Error ? e.message : 'Cererile nu au putut fi încărcate.'))
      .finally(() => setLoading(false));
  }, []);

  const decide = async (claim: PendingClaim, action: 'approve' | 'reject') => {
    if (action === 'reject' && !await confirmAction('Respingi cererea?', 'Contul care așteaptă aprobarea va fi șters.', 'Respinge', true)) return;
    setBusyId(claim.userId);
    setError('');
    setNotice('');
    try {
      await accountClaimReviewApi[action](claim.userId);
      setClaims(current => current.filter(c => c.userId !== claim.userId));
      setNotice(action === 'approve'
        ? `Contul lui ${claim.memberName} a fost activat.`
        : `Cererea lui ${claim.memberName} a fost respinsă.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Acțiunea nu a reușit. Încercați din nou.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold text-ink mb-3 tracking-tight">Cereri de activare</h1>
      <p className="mb-6 max-w-2xl text-base leading-7 text-slate-600">
        Membrii care și-au activat singuri contul. Înainte să aprobi, verifică cu persoana că ea a cerut activarea:
        numărul sau emailul din fișă poate fi vechi și să aparțină acum altcuiva.
      </p>

      {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-red-800">{error}</p>}
      {notice && <p role="status" className="mb-4 rounded-xl bg-green-50 px-4 py-3 text-green-800">{notice}</p>}

      <div className="bg-white rounded-2xl shadow-sm border border-line">
        {loading ? (
          <div className="text-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand mx-auto"></div>
          </div>
        ) : claims.length === 0 ? (
          <p className="text-center text-lg text-slate-600 py-8">Nu există cereri de activare în așteptare.</p>
        ) : (
          <ul className="divide-y divide-slate-200">
            {claims.map(claim => {
              const others = otherContacts(claim);
              const login = loginLabel(claim);
              return (
                <li key={claim.userId} className="flex flex-col gap-4 p-6 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-2 text-base text-slate-700">
                    <Link
                      href={`/dashboard/members/${claim.memberId}`}
                      className="text-lg font-semibold text-brand-ink underline underline-offset-4 hover:text-brand-deep"
                    >
                      {claim.memberName}
                    </Link>
                    <p><span className="font-medium">Activat cu {channelLabel(claim.channel)}:</span> {claim.contact}</p>
                    <p>
                      <span className="font-medium">Alte date de contact din fișă:</span>{' '}
                      {others.length ? others.join(', ') : 'niciuna'}
                    </p>
                    <p>
                      <span className="font-medium">Se va autentifica cu:</span> {login.text}
                      {login.newEmail && (
                        <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-sm font-medium text-amber-900">
                          email nou, nu e în fișă: verifică-l cu persoana
                        </span>
                      )}
                    </p>
                    <p><span className="font-medium">Cerută la:</span> {formatRequestedAt(claim.requestedAt)}</p>
                    {!claim.memberActive && (
                      <p className="rounded-xl bg-red-50 px-3 py-2 font-medium text-red-800">
                        Membrul nu mai este activ în evidență. Respinge cererea.
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2 sm:flex-col">
                    <button
                      onClick={() => decide(claim, 'approve')}
                      disabled={busyId !== null || !claim.memberActive}
                      className="min-h-12 flex-1 rounded-xl bg-brand px-5 font-semibold text-white hover:bg-brand-deep disabled:opacity-50"
                    >
                      Aprobă
                    </button>
                    <button
                      onClick={() => decide(claim, 'reject')}
                      disabled={busyId !== null}
                      className="min-h-12 flex-1 rounded-xl border border-line-strong px-5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Respinge
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
