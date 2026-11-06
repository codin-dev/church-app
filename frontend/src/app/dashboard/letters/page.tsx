'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Mail, Plus } from 'lucide-react';
import ListPageHeader, { primaryButtonClass } from '@/components/ui/ListPageHeader';
import LetterStateBadge from '@/components/letters/LetterStateBadge';
import ConfidentialBadge from '@/components/letters/ConfidentialBadge';
import ConfidentialReadersSection from '@/components/letters/ConfidentialReadersSection';
import { useAuth } from '@/contexts/AuthContext';
import { letterApi, type Letter, type LetterFilter, type LetterState, type LetterType } from '@/lib/letterApi';
import { STATE_LABELS } from '@/components/letters/letterLabels';

const selectClass = 'min-h-12 rounded-xl border border-slate-300 bg-surface px-3 text-slate-800';

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric' });

/** Scrisori: every letter the church drafted or issued, with filters by year, type and state. */
export default function LettersPage() {
  const { hasPermission } = useAuth();
  const canIssue = hasPermission('issue_letters');
  const currentYear = new Date().getFullYear();
  const [filter, setFilter] = useState<LetterFilter>({ year: currentYear });
  const [letters, setLetters] = useState<Letter[]>([]);
  const [types, setTypes] = useState<LetterType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isPastor, setIsPastor] = useState(false);

  useEffect(() => {
    letterApi.access().then(r => setIsPastor(r.data?.confidential === 'full')).catch(() => undefined);
    letterApi.listTypes().then(r => r.success && r.data && setTypes(r.data)).catch(() => undefined);
  }, []);

  useEffect(() => {
    setLoading(true);
    letterApi.list(filter)
      .then(r => {
        if (r.success && r.data) {
          setLetters(r.data);
          setError('');
        } else {
          setError(r.message || 'Scrisorile nu au putut fi încărcate.');
        }
      })
      .catch(() => setError('Scrisorile nu au putut fi încărcate.'))
      .finally(() => setLoading(false));
  }, [filter]);

  const newButton = canIssue && (
    <Link href="/dashboard/letters/new" className={primaryButtonClass}>
      <Plus className="h-5 w-5" aria-hidden="true" /> Scrisoare nouă
    </Link>
  );
  const filtered = filter.letterTypeId !== undefined || filter.state !== undefined;

  return (
    <div>
      <ListPageHeader
        title="Scrisori"
        subtitle="Scrisorile oficiale ale bisericii. Fiecare primește număr din registru când este emisă."
        actions={newButton}
      />

      {isPastor && <ConfidentialReadersSection />}

      <div className="mb-5 flex flex-wrap gap-3" role="group" aria-label="Filtre">
        <select aria-label="Anul" className={selectClass} value={filter.year ?? ''}
          onChange={e => setFilter(f => ({ ...f, year: e.target.value ? Number(e.target.value) : undefined }))}>
          {[currentYear, currentYear - 1, currentYear - 2].map(y => <option key={y} value={y}>{y}</option>)}
          <option value="">Toți anii</option>
        </select>
        <select aria-label="Tipul scrisorii" className={selectClass} value={filter.letterTypeId ?? ''}
          onChange={e => setFilter(f => ({ ...f, letterTypeId: e.target.value ? Number(e.target.value) : undefined }))}>
          <option value="">Toate tipurile</option>
          {types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select aria-label="Starea" className={selectClass} value={filter.state ?? ''}
          onChange={e => setFilter(f => ({ ...f, state: (e.target.value || undefined) as LetterState | undefined }))}>
          <option value="">Toate stările</option>
          {(Object.keys(STATE_LABELS) as LetterState[]).map(s => <option key={s} value={s}>{STATE_LABELS[s].label}</option>)}
        </select>
      </div>

      {loading ? (
        <div className="py-16 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-b-2 border-brand"></div>
        </div>
      ) : error ? (
        <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>
      ) : letters.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line-strong px-6 py-14 text-center">
          <Mail className="mx-auto mb-3 h-10 w-10 text-slate-400" aria-hidden="true" />
          <p className="text-lg font-medium text-slate-800">{filtered ? 'Nicio scrisoare pentru aceste filtre' : 'Nicio scrisoare încă'}</p>
          <p className="mx-auto mt-1 max-w-md text-slate-600">
            {canIssue ? 'Alege tipul și destinatarul, apoi completează textul înainte de emitere.' : 'Scrisorile emise de biserică vor apărea aici.'}
          </p>
          {newButton && <div className="mt-5 flex justify-center">{newButton}</div>}
        </div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {letters.map(letter => (
            <li key={letter.id}>
              <Link href={`/dashboard/letters/${letter.id}`} className="flex items-center gap-4 px-4 py-4 hover:bg-slate-50 sm:px-6">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{letter.recipientName || 'Fără destinatar'}</span>
                    <LetterStateBadge state={letter.state} />
                    {letter.isConfidential && <ConfidentialBadge />}
                  </div>
                  <p className="mt-0.5 text-sm text-slate-600">
                    {letter.letterTypeName}
                    {' · '}
                    {letter.letterNumber ?? `ciornă din ${formatDate(letter.createdAt)}`}
                  </p>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
