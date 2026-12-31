'use client';

import { confirmAction } from '@/components/feedback/feedback';
import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { pushApi, type PushDelivery } from '@/lib/api/push';
import type { CommunicationFilters } from '@/lib/communicationApi';

interface PushBroadcastPanelProps {
  filters: CommunicationFilters;
}

/**
 * Communication: a short push notification to every member (matching the filters) who turned
 * notifications on. Independent of the email form; hidden when the server has push turned off.
 */
export function PushBroadcastPanel({ filters }: PushBroadcastPanelProps) {
  const [enabled, setEnabled] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PushDelivery | null>(null);

  useEffect(() => {
    pushApi.getPublicKey()
      .then(response => setEnabled(Boolean(response.data?.publicKey)))
      .catch(() => setEnabled(false));
  }, []);

  const invalidAgeRange = Boolean(filters.minAge && filters.maxAge && Number(filters.minAge) > Number(filters.maxAge));

  useEffect(() => {
    if (!enabled || invalidAgeRange) return;
    let cancelled = false;
    setCount(null);
    const timeout = window.setTimeout(() => {
      pushApi.countRecipients(filters)
        .then(response => { if (!cancelled) setCount(response.data?.count ?? 0); })
        .catch(() => { if (!cancelled) setCount(0); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timeout); };
  }, [enabled, filters, invalidAgeRange]);

  if (!enabled) return null;

  const handleSend = async () => {
    if (!title.trim() || !message.trim()) {
      setError('Completați titlul și mesajul notificării.');
      return;
    }
    if (!await confirmAction('Trimiți notificarea?', `Destinatari: ${count}`, 'Trimite notificarea')) return;
    setSending(true);
    setError('');
    setResult(null);
    try {
      const response = await pushApi.sendBulk(title, message, filters);
      setResult(response.data || null);
      setTitle('');
      setMessage('');
    } catch (sendError: any) {
      setError(sendError.message || 'Notificarea nu a putut fi trimisă.');
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="mt-6 rounded-xl bg-white p-6 shadow" aria-labelledby="push-heading">
      <div className="flex items-center gap-2">
        <Bell className="h-5 w-5 text-brand-ink" aria-hidden="true" />
        <h2 id="push-heading" className="text-xl font-semibold text-slate-900">Notificare pe telefon</h2>
      </div>
      <p className="mt-1 text-sm text-slate-600">
        Un anunț scurt, trimis membrilor care au pornit notificările. Se aplică filtrele de mai sus, nu lista de emailuri.
      </p>

      {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {result && (
        <p role="status" className="mt-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900">
          Notificare pusă în coadă pentru <strong>{result.sent} persoane</strong>{result.failed > 0 && `. Pentru ${result.failed} destinatari nu mai există dispozitive disponibile`}.
        </p>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <label className="block text-sm font-semibold text-slate-800">
          Titlu
          <input value={title} maxLength={100} onChange={event => setTitle(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" placeholder="De exemplu: Program schimbat duminică" />
          <span className="mt-1 block text-right text-xs font-normal text-slate-500">{title.length}/100</span>
        </label>
        <label className="block text-sm font-semibold text-slate-800">
          Mesaj
          <textarea value={message} maxLength={300} onChange={event => setMessage(event.target.value)} rows={3} className="mt-1 w-full resize-y rounded-lg border border-slate-300 px-3 py-2" placeholder="Textul scurt al notificării" />
          <span className="mt-1 block text-right text-xs font-normal text-slate-500">{message.length}/300</span>
        </label>
      </div>
      <button
        type="button"
        onClick={handleSend}
        disabled={sending || !count || invalidAgeRange}
        className="mt-2 w-full rounded-xl bg-brand px-5 py-3 font-semibold text-white hover:bg-brand-deep disabled:cursor-not-allowed disabled:opacity-50 lg:w-auto"
      >
        {sending ? 'Se trimite…' : count === null ? 'Se numără destinatarii…' : `Trimite notificarea către ${count} persoane`}
      </button>
    </section>
  );
}
