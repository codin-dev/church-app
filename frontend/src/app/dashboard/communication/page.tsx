'use client';

import { confirmAction } from '@/components/feedback/feedback';
import { useCallback, useEffect, useRef, useState } from 'react';
import { communicationApi, CommunicationFilters, EmailRecipient, BulkEmailResult } from '@/lib/communicationApi';
import { PushBroadcastPanel } from '@/components/pwa/PushBroadcastPanel';

const EMPTY_FILTERS: CommunicationFilters = {
  gender: '',
  isRegistered: '',
  minAge: '',
  maxAge: '',
};

export default function CommunicationPage() {
  const [recipients, setRecipients] = useState<EmailRecipient[]>([]);
  const [totalRecipients, setTotalRecipients] = useState(0);
  const [offset, setOffset] = useState(0);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [loadingRecipients, setLoadingRecipients] = useState(true);
  const [sending, setSending] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [sendError, setSendError] = useState('');
  const [result, setResult] = useState<BulkEmailResult | null>(null);
  const requestVersion = useRef(0);

  const loadRecipients = useCallback(async (activeFilters: CommunicationFilters, activeOffset: number) => {
    const currentRequest = ++requestVersion.current;
    setLoadingRecipients(true);
    setLoadError('');
    try {
      const response = await communicationApi.getRecipients(activeFilters, activeOffset);
      if (currentRequest === requestVersion.current) {
        setRecipients(response.data?.recipients || []);
        setTotalRecipients(response.data?.total || 0);
      }
    } catch (error: any) {
      if (currentRequest === requestVersion.current) {
        setRecipients([]);
        setTotalRecipients(0);
        setLoadError(error.message || 'Lista destinatarilor nu a putut fi încărcată.');
      }
    } finally {
      if (currentRequest === requestVersion.current) setLoadingRecipients(false);
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => loadRecipients(filters, offset), 250);
    return () => window.clearTimeout(timeout);
  }, [filters, offset, loadRecipients]);

  const changeFilter = (key: keyof CommunicationFilters, value: string) => {
    requestVersion.current++;
    setLoadingRecipients(true);
    setFilters(previous => ({ ...previous, [key]: value }));
    setOffset(0);
    setSelectedIds([]);
    setResult(null);
    setSendError('');
  };

  const toggleRecipient = (id: number) => {
    setSelectedIds(previous => previous.includes(id)
      ? previous.filter(selected => selected !== id)
      : [...previous, id]);
    setResult(null);
  };

  const toggleAll = () => {
    const pageIds = recipients.map(item => item.id);
    setSelectedIds(previous => {
      const allPageSelected = pageIds.every(id => previous.includes(id));
      return allPageSelected
        ? previous.filter(id => !pageIds.includes(id))
        : [...new Set([...previous, ...pageIds])];
    });
    setResult(null);
  };

  const resetFilters = () => {
    requestVersion.current++;
    setLoadingRecipients(true);
    setFilters(EMPTY_FILTERS);
    setOffset(0);
    setSelectedIds([]);
    setResult(null);
    setSendError('');
  };

  const handleSend = async () => {
    if (!subject.trim() || !message.trim()) {
      setSendError('Completați subiectul și mesajul înainte de trimitere.');
      return;
    }
    if (selectedIds.length === 0 || selectedIds.length > 500) {
      setSendError('Selectați între 1 și 500 de destinatari pentru fiecare trimitere.');
      return;
    }
    const confirmed = await confirmAction('Trimiți mesajul?', `Destinatari: ${selectedIds.length}. Fiecare va primi un e-mail separat.`, 'Trimite mesajul');
    if (!confirmed) return;

    setSending(true);
    setSendError('');
    setResult(null);
    try {
      const response = await communicationApi.sendEmail(selectedIds, subject, message, filters);
      setResult(response.data || null);
      if (response.data?.failedMemberIds.length) {
        setSelectedIds(response.data.failedMemberIds);
      } else if (response.data?.sent) {
        setSubject('');
        setMessage('');
        setSelectedIds([]);
      }
    } catch (error: any) {
      setSendError(error.message || 'Emailurile nu au putut fi trimise. Verificați configurarea Gmail.');
    } finally {
      setSending(false);
    }
  };

  const allSelected = recipients.length > 0 && recipients.every(recipient => selectedIds.includes(recipient.id));
  const minGreaterThanMax = Boolean(filters.minAge && filters.maxAge && Number(filters.minAge) > Number(filters.maxAge));

  return (
    <main className="mx-auto max-w-6xl">
      <div className="mb-6">
        <h1 className="font-display text-3xl font-semibold text-ink tracking-tight">Comunicare prin email</h1>
        <p className="mt-2 text-slate-600">Compuneți un mesaj și selectați membrii activi care îl vor primi.</p>
      </div>

      {loadError && (
        <div role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {loadError}
        </div>
      )}
      {sendError && (
        <div role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {sendError}
        </div>
      )}
      {result && (
        <div role="status" aria-live="polite" className={`mb-5 rounded-lg border p-4 text-sm ${result.failed ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-green-200 bg-green-50 text-green-900'}`}>
          Trimitere încheiată: <strong>{result.sent} trimise</strong>, {result.failed} eșuate și {result.skipped} omise.
          {result.failed > 0 && ` Doar cele ${result.failed} eșuate sunt selectate; corectați problema și trimiteți din nou pentru a evita dublarea mesajelor deja livrate.`}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.85fr)]">
        <section className="rounded-xl bg-white p-6 shadow" aria-labelledby="compose-heading">
          <h2 id="compose-heading" className="text-xl font-semibold text-slate-900">Compune mesajul</h2>
          <div className="mt-5 space-y-5">
            <label className="block text-sm font-semibold text-slate-800">
              Subiect
              <input value={subject} maxLength={200} onChange={event => setSubject(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" placeholder="Subiectul mesajului" />
              <span className="mt-1 block text-right text-xs font-normal text-slate-500">{subject.length}/200</span>
            </label>
            <label className="block text-sm font-semibold text-slate-800">
              Mesaj
              <textarea value={message} maxLength={10000} onChange={event => setMessage(event.target.value)} rows={12} className="mt-1 w-full resize-y rounded-lg border border-slate-300 px-3 py-2" placeholder="Scrieți mesajul. Va fi trimis ca text și ca email formatat simplu." />
              <span className="mt-1 block text-right text-xs font-normal text-slate-500">{message.length}/10.000</span>
            </label>
            <p className="rounded-lg bg-brand-50 p-3 text-sm text-brand-ink">
              Destinatarii primesc mesaje individuale; adresele lor nu sunt vizibile celorlalți. Limita acestui lot este 500 de emailuri.
            </p>
            <button
              type="button"
              onClick={handleSend}
              disabled={sending || loadingRecipients || selectedIds.length === 0 || selectedIds.length > 500 || minGreaterThanMax}
              className="w-full rounded-xl bg-brand px-5 py-3 font-semibold text-white hover:bg-brand-deep disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sending ? 'Se trimit mesajele…' : `Trimite către ${selectedIds.length} destinatari`}
            </button>
          </div>
        </section>

        <aside className="space-y-6">
          <section className="rounded-xl bg-white p-6 shadow" aria-labelledby="filters-heading">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="filters-heading" className="text-xl font-semibold text-slate-900">Filtre destinatari</h2>
                <p className="mt-1 text-sm text-slate-600">Se includ doar membri activi cu adresă de email.</p>
              </div>
              <button type="button" onClick={resetFilters} className="text-sm font-medium text-brand-ink hover:underline">
                Resetează
              </button>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
              <label className="block text-sm font-semibold text-slate-800">
                Gen
                <select value={filters.gender} onChange={event => changeFilter('gender', event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2">
                  <option value="">Toți</option><option value="M">Masculin</option><option value="F">Feminin</option>
                </select>
              </label>
              <label className="block text-sm font-semibold text-slate-800">
                Statut înregistrare
                <select value={filters.isRegistered} onChange={event => changeFilter('isRegistered', event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2">
                  <option value="">Toți</option><option value="true">Membri înregistrați</option><option value="false">Aparținători</option>
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm font-semibold text-slate-800">
                  Vârstă minimă
                  <input type="number" min="1" max="120" value={filters.minAge} onChange={event => changeFilter('minAge', event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                </label>
                <label className="block text-sm font-semibold text-slate-800">
                  Vârstă maximă
                  <input type="number" min="1" max="120" value={filters.maxAge} onChange={event => changeFilter('maxAge', event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                </label>
              </div>
            </div>
            {minGreaterThanMax && <p role="alert" className="mt-3 text-sm text-red-700">Vârsta minimă trebuie să fie mai mică sau egală cu vârsta maximă.</p>}
          </section>

          <section className="rounded-xl bg-white p-6 shadow" aria-labelledby="recipients-heading">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="recipients-heading" className="text-xl font-semibold text-slate-900">Destinatari</h2>
                <p className="mt-1 text-sm text-slate-600">
                  {loadingRecipients ? 'Se încarcă lista…' : `${selectedIds.length} selectați · ${totalRecipients} destinatari eligibili`}
                </p>
              </div>
              <button type="button" onClick={toggleAll} disabled={loadingRecipients || recipients.length === 0} className="text-sm font-medium text-brand-ink hover:underline disabled:text-slate-400">
                {allSelected ? 'Deselectează pagina' : 'Selectează pagina'}
              </button>
            </div>
            <div className="mt-4 max-h-[28rem] divide-y overflow-y-auto">
              {!loadingRecipients && recipients.length === 0 && !loadError && (
                <p className="py-8 text-center text-sm text-slate-500">Nu există destinatari care corespund filtrelor.</p>
              )}
              {recipients.map(recipient => (
                <label key={recipient.id} className="flex cursor-pointer items-start gap-3 py-3 hover:bg-slate-50">
                  <input type="checkbox" disabled={loadingRecipients} checked={selectedIds.includes(recipient.id)} onChange={() => toggleRecipient(recipient.id)} className="mt-1 h-4 w-4 rounded border-slate-300 text-brand-ink focus:ring-focus disabled:cursor-wait" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-slate-900">{recipient.full_name}</span>
                    <span className="block truncate text-xs text-slate-500">{recipient.email}</span>
                  </span>
                </label>
              ))}
            </div>
            {selectedIds.length > 500 && <p role="alert" className="mt-3 text-sm text-amber-800">Selectarea depășește limita de 500 pentru un lot. Deselectați cel puțin {selectedIds.length - 500} persoane.</p>}
            {totalRecipients > 100 && (
              <div className="mt-4 flex items-center justify-between border-t pt-4 text-sm">
                <button type="button" onClick={() => { requestVersion.current++; setLoadingRecipients(true); setOffset(Math.max(0, offset - 100)); }} disabled={offset === 0 || loadingRecipients} className="font-medium text-brand-ink hover:underline disabled:text-slate-400">Anterior</button>
                <span className="text-slate-600">{offset + 1}–{Math.min(offset + 100, totalRecipients)} din {totalRecipients}</span>
                <button type="button" onClick={() => { requestVersion.current++; setLoadingRecipients(true); setOffset(offset + 100); }} disabled={offset + 100 >= totalRecipients || loadingRecipients} className="font-medium text-brand-ink hover:underline disabled:text-slate-400">Următorii</button>
              </div>
            )}
          </section>
        </aside>
      </div>

      <PushBroadcastPanel filters={filters} />
    </main>
  );
}
