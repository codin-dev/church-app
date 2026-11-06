'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, Smartphone } from 'lucide-react';
import { agendaApi, agendaFeedUrl } from '@/lib/api/agenda';
import BottomSheet from './BottomSheet';
import { primaryButtonClass, secondaryButtonClass } from '@/components/ui/ListPageHeader';

const bigButton = (base: string) => `${base} w-full sm:w-full text-lg font-semibold`;

/** Puts the agenda in the phone's own calendar app, which then keeps itself up to date. */
export default function PhoneCalendarSheet({ onClose }: { onClose: () => void }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [renewed, setRenewed] = useState(false);
  const [isApple, setIsApple] = useState(true);

  const load = async (renew: boolean) => {
    setError('');
    try {
      const response = await agendaApi.feedToken(renew);
      if (response.data) setUrl(agendaFeedUrl(response.data.token));
      if (renew) setRenewed(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Linkul nu a putut fi creat');
    }
  };

  useEffect(() => {
    setIsApple(!/android/i.test(navigator.userAgent));
    void load(false);
  }, []);

  const webcal = url.replace(/^https?:\/\//, 'webcal://');
  const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;

  const copy = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const appleButton = (
    <a key="apple" href={webcal} className={bigButton(isApple ? primaryButtonClass : secondaryButtonClass)}>
      <Smartphone className="h-5 w-5" aria-hidden /> Pe iPhone
    </a>
  );
  const googleButton = (
    <a key="google" href={google} target="_blank" rel="noopener noreferrer" className={bigButton(isApple ? secondaryButtonClass : primaryButtonClass)}>
      <Smartphone className="h-5 w-5" aria-hidden /> Pe Android (Google Calendar)
    </a>
  );

  return (
    <BottomSheet title="În calendarul telefonului" onClose={onClose}>
      <p className="text-lg text-ink-body">
        Agenda apare în calendarul obișnuit al telefonului și se actualizează singură.
      </p>
      {error && <p className="mt-4 text-base text-red-700" role="alert">{error}</p>}
      {url && (
        <div className="mt-6 space-y-3">
          {isApple ? [appleButton, googleButton] : [googleButton, appleButton]}
          <button type="button" onClick={copy} className={bigButton(secondaryButtonClass)}>
            {copied ? <Check className="h-5 w-5" aria-hidden /> : <Copy className="h-5 w-5" aria-hidden />}
            {copied ? 'Linkul a fost copiat' : 'Copiază linkul (alt calendar)'}
          </button>
        </div>
      )}
      <ul className="mt-6 list-disc space-y-2 pl-5 text-base text-ink-soft">
        <li>Evenimentele noi apar în telefon după cel mult câteva ore.</li>
        <li>Pentru a adăuga sau modifica, folosiți tot această pagină.</li>
        <li>Linkul este doar al dumneavoastră. Nu îl trimiteți altcuiva.</li>
      </ul>
      <div className="mt-6 border-t border-line pt-4">
        {renewed ? (
          <p className="text-base text-emerald-700">Linkul nou este gata. Cel vechi nu mai funcționează.</p>
        ) : (
          <button type="button" onClick={() => load(true)} className="min-h-12 text-base text-ink-soft underline">
            Linkul a ajuns la altcineva? Faceți unul nou
          </button>
        )}
      </div>
    </BottomSheet>
  );
}
