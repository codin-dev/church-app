'use client';

import { useEffect, useState } from 'react';
import { updateRequestApi } from '@/lib/updateRequestApi';
import type { UpdateRequestChannel, UpdateRequestContext, UpdateRequestSendResult } from '@/types';

interface Props {
  memberId: number;
  memberName: string;
  onClose: () => void;
  /** Called after at least one channel went out (the member now has the «Necesită actualizare» tag) */
  onSent: () => void;
}

const CHANNEL_LABELS: Record<UpdateRequestChannel, string> = {
  whatsapp: 'WhatsApp (de pe telefonul dumneavoastră)',
  sms: 'SMS',
  email: 'Email',
};
const CHANNEL_NAMES: Record<UpdateRequestChannel, string> = { whatsapp: 'WhatsApp', sms: 'SMS', email: 'email' };
const CHANNEL_TITLES: Record<UpdateRequestChannel, string> = { whatsapp: 'WhatsApp', sms: 'SMS', email: 'Email' };
const RESULT_WORDS = { sent: 'trimis', opened: 'deschis', failed: 'nu a putut fi trimis' } as const;

const listOf = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} și ${words.slice(-1)[0]}` : words[0] ?? '');
const shortDate = (iso: string) => new Date(iso).toLocaleDateString('ro-RO', { day: '2-digit', month: '2-digit', year: 'numeric' });
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Cererea nu a putut fi trimisă. Încercați din nou.');

/** «Cere actualizarea datelor»: which text the member gets, on which channels, and a preview before sending. */
export default function UpdateRequestDialog({ memberId, memberName, onClose, onSent }: Props) {
  const [context, setContext] = useState<UpdateRequestContext | null>(null);
  const [picked, setPicked] = useState<UpdateRequestChannel[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<UpdateRequestSendResult | null>(null);

  useEffect(() => {
    updateRequestApi.context(memberId)
      .then(response => {
        if (!response.data) return;
        setContext(response.data);
        setPicked(response.data.channels.filter(c => c.available).map(c => c.channel).slice(0, 1));
      })
      .catch(e => setError(errorText(e)));
  }, [memberId]);

  const toggle = (channel: UpdateRequestChannel) =>
    setPicked(current => (current.includes(channel) ? current.filter(c => c !== channel) : [...current, channel]));

  const send = async () => {
    if (!context || picked.length === 0) return;
    // Opened before any await, so phones do not block the new tab
    if (picked.includes('whatsapp') && context.whatsappUrl) window.open(context.whatsappUrl, '_blank', 'noopener');
    setSending(true);
    setError('');
    try {
      const response = await updateRequestApi.send(memberId, picked);
      if (response.data) {
        setResult(response.data);
        if (response.data.tagged) onSent();
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSending(false);
    }
  };

  const shownChannels = context?.channels ?? [];
  return (
    <div className="fixed inset-0 bg-slate-950/50 flex items-center justify-center z-50 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="update-request-title" className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] flex flex-col">
        <div className="p-6 pb-3">
          <h2 id="update-request-title" className="text-xl font-semibold text-slate-900">Cere actualizarea datelor</h2>
          <p className="text-sm text-slate-600 mt-1">{memberName}</p>
        </div>

        <div className="px-6 overflow-y-auto flex-1 space-y-4 pb-2">
          {!context && !error && <p className="py-6 text-center text-sm text-slate-500">Se încarcă…</p>}
          {result ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
              <ul className="space-y-1">
                {(Object.keys(result.results) as UpdateRequestChannel[]).map(channel => (
                  <li key={channel}>{CHANNEL_TITLES[channel]}: {RESULT_WORDS[result.results[channel]!]}</li>
                ))}
              </ul>
              {result.tagged && <p className="mt-2 text-sm">Membrul are acum eticheta «Necesită actualizare».</p>}
              {!result.recorded && Object.values(result.results).some(r => r !== 'failed') && (
                <p className="mt-2 text-sm text-amber-900">Mesajul a plecat, dar cererea nu a putut fi notată în fișă. Nu o trimiteți din nou; puneți eticheta de mână.</p>
              )}
            </div>
          ) : context && (
            <>
              {context.blocked && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{context.blocked}</p>}
              <p className="text-sm text-slate-700">
                {context.variant === 'no_account'
                  ? 'Membrul nu are cont activ: mesajul îl trimite să-și activeze contul.'
                  : 'Membrul are cont: mesajul îl trimite să intre în cont.'}
              </p>
              {context.warnings.map(warning => (
                <p key={warning} className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{warning}</p>
              ))}
              {context.lastRequest && (
                <p className="text-sm text-slate-700">
                  Ultima cerere: {shortDate(context.lastRequest.sentAt)}, pe {listOf(context.lastRequest.channels.map(c => CHANNEL_NAMES[c]))}.
                </p>
              )}
              {shownChannels.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">Fișa nu are nici telefon, nici email.</p>
              ) : (
                <fieldset>
                  <legend className="mb-2 text-sm font-semibold text-slate-800">Trimite pe</legend>
                  <div className="space-y-2">
                    {shownChannels.map(({ channel, available, reason }) => (
                      <label key={channel} className={`flex min-h-12 items-start gap-3 rounded-xl border border-slate-300 px-4 py-3 ${available ? 'cursor-pointer' : 'opacity-60'}`}>
                        <input
                          type="checkbox"
                          checked={picked.includes(channel)}
                          disabled={!available || !!context.blocked}
                          onChange={() => toggle(channel)}
                          className="mt-0.5 h-5 w-5 accent-brand"
                        />
                        <span>
                          <span className="block text-sm text-slate-800">{CHANNEL_LABELS[channel]}</span>
                          {reason && <span className="block text-xs text-slate-500">{reason}</span>}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              {(picked.includes('sms') || picked.includes('whatsapp') || !picked.includes('email')) && (
                <div>
                  <p className="mb-1 text-sm font-semibold text-slate-800">Mesajul pe SMS și WhatsApp</p>
                  <p className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm leading-6 text-slate-900">{context.shortText}</p>
                </div>
              )}
              {picked.includes('email') && context.email && (
                <div>
                  <p className="mb-1 text-sm font-semibold text-slate-800">Emailul: {context.email.subject}</p>
                  {/* Sanitized on the server: editor formatting and the two link buttons only */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm leading-6 text-slate-900 [&_p]:mb-2" dangerouslySetInnerHTML={{ __html: context.email.html }} />
                </div>
              )}
            </>
          )}
          {error && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        </div>

        <div className="p-6 pt-3 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end border-t border-line">
          <button type="button" onClick={onClose} className="min-h-12 rounded-xl border border-line-strong bg-surface px-4 text-slate-800 hover:bg-slate-50">
            {result ? 'Închide' : 'Renunță'}
          </button>
          {!result && (
            <button
              type="button"
              onClick={send}
              disabled={!context || !!context.blocked || picked.length === 0 || sending}
              className="min-h-12 rounded-xl bg-brand px-5 font-medium text-white hover:bg-brand-deep disabled:opacity-50"
            >
              {sending ? 'Se trimite…' : 'Trimite'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
