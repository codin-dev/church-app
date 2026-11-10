'use client';

import { useEffect, useRef, useState } from 'react';
import { LifeBuoy } from 'lucide-react';
import { primaryButtonClass, secondaryButtonClass } from '@/components/ui/ListPageHeader';
import { useEscapeKey } from '@/hooks/useEscapeKey';
import { downloadRecoveryKit, RECOVERY_KIT_ANCHOR } from '@/lib/api/recoveryKit';

/** Full width and allowed to wrap: the card sits in a narrow column */
const downloadButtonClass =
  'flex w-full min-h-12 items-center justify-center rounded-xl bg-brand px-5 py-3 text-lg font-semibold text-white transition hover:bg-brand-deep disabled:opacity-50';

interface RecoveryKitPasswordDialogProps {
  onDownloaded: () => void;
  onClose: () => void;
}

/** Asks for the account password again, then saves the kit as a text file. */
export function RecoveryKitPasswordDialog({ onDownloaded, onClose }: RecoveryKitPasswordDialogProps) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEscapeKey(onClose, !busy);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('Scrieți parola contului.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await downloadRecoveryKit(password);
      onDownloaded();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Kitul de recuperare nu a putut fi descărcat. Încercați din nou.');
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 sm:items-center sm:p-4">
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="recovery-kit-title"
        className="w-full max-w-lg rounded-t-2xl bg-white p-6 sm:rounded-2xl"
      >
        <h2 id="recovery-kit-title" className="mb-2 font-display text-2xl font-semibold text-ink">Confirmați cu parola</h2>
        <p className="mb-4 text-lg text-ink-soft">Kitul conține cheile secrete ale aplicației. Scrieți parola contului dumneavoastră.</p>
        <label htmlFor="recovery-kit-password" className="mb-2 block text-base font-semibold text-slate-800">Parola</label>
        <input
          id="recovery-kit-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={e => { setPassword(e.target.value); setError(''); }}
          autoFocus
          aria-invalid={error ? true : undefined}
          className="w-full min-h-12 rounded-xl border border-slate-300 px-4 py-3 text-lg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus/20"
        />
        {error && <p role="alert" className="mt-2 text-base text-red-700">{error}</p>}
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="submit" disabled={busy} className={primaryButtonClass}>
            {busy ? 'Se descarcă...' : 'Descarcă'}
          </button>
          <button type="button" onClick={onClose} disabled={busy} className={secondaryButtonClass}>Renunță</button>
        </div>
      </form>
    </div>
  );
}

/** Settings card for admins: what the recovery kit is, and the button that downloads it. */
export default function RecoveryKitCard() {
  const [asking, setAsking] = useState(false);
  const [saved, setSaved] = useState(false);
  const card = useRef<HTMLDivElement>(null);

  // The reminder links here; the page shows a spinner first, so the browser's own jump to the anchor misses it
  useEffect(() => {
    if (window.location.hash === `#${RECOVERY_KIT_ANCHOR}`) card.current?.scrollIntoView({ block: 'start' });
  }, []);

  return (
    <div id={RECOVERY_KIT_ANCHOR} ref={card} className="scroll-mt-24 bg-white rounded-2xl shadow-sm p-6 border border-line">
      <h2 className="flex items-center gap-2 text-xl font-semibold text-slate-900 mb-2">
        <LifeBuoy className="h-5 w-5 text-brand-ink" aria-hidden="true" />Kit de recuperare
      </h2>
      <p className="text-lg text-slate-700 mb-2">
        Un fișier cu cheile secrete ale aplicației. Fără el, copiile de siguranță nu pot fi folosite dacă serverul se pierde.
      </p>
      <p className="text-lg text-slate-700 mb-4">
        Păstrați-l într-un manager de parole și tipărit pe hârtie. Nu îl păstrați pe server.
      </p>
      {saved && <p role="status" className="mb-4 text-lg font-semibold text-green-800">Kitul a fost descărcat. Mutați fișierul într-un loc sigur.</p>}
      <button type="button" onClick={() => setAsking(true)} className={downloadButtonClass}>Descarcă kitul de recuperare</button>
      {asking && (
        <RecoveryKitPasswordDialog
          onClose={() => setAsking(false)}
          onDownloaded={() => { setAsking(false); setSaved(true); }}
        />
      )}
    </div>
  );
}
