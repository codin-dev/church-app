'use client';

import { useEffect, useState } from 'react';
import { Info } from 'lucide-react';
import { checkForUpdate, getVersion, type VersionInfoDto } from '@/lib/api/system';
import { SHOW_RELEASE_NOTICE_EVENT, updateCheckMessage } from '@/lib/releaseNotice';

const TONE_CLASS = {
  ok: 'text-slate-700',
  new: 'font-semibold text-amber-900',
  error: 'text-red-700',
} as const;

/**
 * Settings card for admins and secretaries: the installed app version, checked before and after an update and quoted
 * when asking for help, plus a button that asks the server to look for a new version now instead of waiting for its
 * twice-a-day check. Renders nothing when the version cannot be read.
 */
export default function VersionInfo() {
  const [version, setVersion] = useState<VersionInfoDto | null>(null);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof updateCheckMessage> | null>(null);

  useEffect(() => {
    getVersion().then(setVersion).catch(() => setVersion(null));
  }, []);

  const check = async () => {
    setChecking(true);
    setResult(null);
    try {
      const answer = await checkForUpdate();
      setResult(updateCheckMessage(answer));
      const latest = answer.notice.updateAvailable?.latest ?? null;
      if (answer.checked) setVersion(v => (v ? { ...v, latest } : v));
      if (latest) window.dispatchEvent(new CustomEvent(SHOW_RELEASE_NOTICE_EVENT, { detail: answer.notice }));
    } catch {
      setResult({ text: 'Nu am putut verifica acum. Încercați mai târziu.', tone: 'error' });
    } finally {
      setChecking(false);
    }
  };

  if (!version) return null;
  return (
    <div className="bg-white rounded-2xl shadow-sm p-6 border border-line">
      <h2 className="flex items-center gap-2 text-xl font-semibold text-slate-900 mb-2">
        <Info className="h-5 w-5 text-brand-ink" aria-hidden="true" />Despre aplicație
      </h2>
      <p className="text-lg text-slate-700">
        Versiunea instalată: <span className="font-semibold text-slate-900">{version.version}</span>
      </p>
      {version.latest && !result && (
        <p className="mt-1 text-lg font-semibold text-amber-900">Versiune nouă disponibilă: {version.latest}</p>
      )}
      <button
        type="button"
        onClick={check}
        disabled={checking}
        className="mt-4 min-h-12 w-full rounded-xl border border-brand px-4 text-lg font-semibold text-brand-ink hover:bg-brand-50 disabled:opacity-60"
      >
        {checking ? 'Se verifică…' : 'Verifică dacă există o versiune nouă'}
      </button>
      <p role="status" className={`mt-2 text-lg ${result ? TONE_CLASS[result.tone] : ''}`}>{result?.text ?? ''}</p>
    </div>
  );
}
