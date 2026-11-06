'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, FilePlus } from 'lucide-react';
import ListPageHeader, { primaryButtonClass } from '@/components/ui/ListPageHeader';
import RecipientPicker, { EMPTY_RECIPIENT, type Recipient } from '@/components/letters/RecipientPicker';
import { letterApi, type LetterType } from '@/lib/letterApi';
import { memberApi } from '@/lib/memberApi';

/** First words of a template, for the type cards */
function firstLine(html: string): string {
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return text.length > 110 ? `${text.slice(0, 110)}…` : text;
}

const stepClass = 'rounded-2xl border border-line bg-surface p-4 sm:p-6';
const stepTitle = 'mb-4 flex items-center gap-3 text-lg font-semibold text-slate-900';
const stepNumber = 'flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-sm text-white';

function NewLetterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [types, setTypes] = useState<LetterType[]>([]);
  const [typeId, setTypeId] = useState<number | null>(null);
  const [recipient, setRecipient] = useState<Recipient>(EMPTY_RECIPIENT);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    letterApi.listTypes(true)
      .then(r => {
        if (r.success && r.data) {
          setTypes(r.data);
          if (r.data.length === 1) setTypeId(r.data[0].id);
        }
      })
      .catch(() => setError('Tipurile de scrisori nu au putut fi încărcate.'))
      .finally(() => setLoading(false));
  }, []);

  // From a member's page: the member is already chosen
  const memberId = Number(searchParams.get('memberId')) || null;
  useEffect(() => {
    if (!memberId) return;
    memberApi.getById(memberId)
      .then(r => r.success && r.data && setRecipient(previous => ({
        ...previous, kind: 'member', member: { id: memberId, name: r.data!.full_name },
      })))
      .catch(() => undefined);
  }, [memberId]);

  const hasNeutral = Boolean(types.find(t => t.id === typeId)?.bodyNeutral);

  const create = async () => {
    setError('');
    if (!typeId) return setError('Alege tipul scrisorii.');
    if (recipient.kind === 'member' && !recipient.member) return setError('Alege membrul căruia îi scrii.');
    if (recipient.kind === 'other' && !recipient.name.trim()) return setError('Scrie numele destinatarului.');
    if (recipient.kind === 'other' && recipient.variant === 'N' && !hasNeutral) return setError('Alege textul folosit: pentru un frate sau pentru o soră.');
    setCreating(true);
    try {
      const response = await letterApi.create(recipient.kind === 'member'
        ? { letterTypeId: typeId, memberId: recipient.member!.id }
        : { letterTypeId: typeId, recipientName: recipient.name, recipientAddress: recipient.address, variant: recipient.variant });
      if (response.success && response.data) {
        router.push(`/dashboard/letters/${response.data.id}`);
      } else {
        setError(response.message || 'Ciorna nu a putut fi creată.');
        setCreating(false);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Ciorna nu a putut fi creată.');
      setCreating(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/dashboard/letters" className="mb-4 inline-flex min-h-10 items-center gap-1.5 text-brand-ink hover:underline">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Înapoi la scrisori
      </Link>
      <ListPageHeader title="Scrisoare nouă" subtitle="Alegi tipul și destinatarul. Textul se completează singur și îl poți modifica înainte de emitere." />

      {loading ? (
        <div className="py-16 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-b-2 border-brand"></div>
        </div>
      ) : types.length === 0 ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
          Nu există niciun tip de scrisoare activ. Adaugă unul din{' '}
          <Link href="/dashboard/settings/letter-models" className="font-medium underline">Setări → Modele scrisori</Link>.
        </p>
      ) : (
        <div className="grid gap-5">
          <section className={stepClass} aria-labelledby="step-type">
            <h2 id="step-type" className={stepTitle}><span className={stepNumber}>1</span> Ce fel de scrisoare?</h2>
            <div role="radiogroup" aria-labelledby="step-type" className="grid gap-3 sm:grid-cols-2">
              {types.map(t => (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={typeId === t.id}
                  onClick={() => setTypeId(t.id)}
                  className={`rounded-xl border p-4 text-left ${typeId === t.id ? 'border-brand bg-brand-50 ring-1 ring-brand' : 'border-line-strong hover:bg-slate-50'}`}
                >
                  <span className="block font-semibold text-slate-900">{t.name}</span>
                  <span className="mt-1 block text-sm text-slate-600">{firstLine(t.bodyMale)}</span>
                </button>
              ))}
            </div>
          </section>

          <section className={stepClass} aria-labelledby="step-recipient">
            <h2 id="step-recipient" className={stepTitle}><span className={stepNumber}>2</span> Cui îi scrii?</h2>
            <RecipientPicker value={recipient} onChange={setRecipient} hasNeutral={hasNeutral} />
          </section>

          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}

          <div className="flex justify-end">
            <button type="button" onClick={create} disabled={creating} className={`${primaryButtonClass} disabled:opacity-50`}>
              <FilePlus className="h-5 w-5" aria-hidden="true" />
              {creating ? 'Se pregătește…' : 'Creează ciorna'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Scrisoare nouă: the type, then the recipient, then the draft opens. */
export default function NewLetterPage() {
  return (
    <Suspense fallback={<div className="py-16 text-center"><div className="mx-auto h-8 w-8 animate-spin rounded-full border-b-2 border-brand"></div></div>}>
      <NewLetterForm />
    </Suspense>
  );
}
