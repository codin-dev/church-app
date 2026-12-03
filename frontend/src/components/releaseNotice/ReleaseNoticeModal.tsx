'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { getReleaseNotice, markReleaseNoticeSeen } from '@/lib/api/system';
import { formatReleaseDate, noticeToShow, SHOW_RELEASE_NOTICE_EVENT, versionsBehind, type ReleaseNotice } from '@/lib/releaseNotice';
import ReleaseNotesList, { type NotesEntry } from './ReleaseNotesList';

const DIALOG_ID = 'release-notice-dialog';

/**
 * True while another modal dialog (for example the notification preferences prompt) is on the page, so this
 * notice waits for it instead of opening on top of it. Watches the DOM because those dialogs load on their own.
 */
function useOtherModalOpen(ownId: string): boolean {
  const [other, setOther] = useState(false);
  useEffect(() => {
    const check = () => setOther(
      Array.from(document.querySelectorAll('[aria-modal="true"]')).some(el => el.id !== ownId)
    );
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [ownId]);
  return other;
}

/**
 * Tells administrators and secretaries about a new app version or what the installed update brought.
 * Fetched once per mount; a failed request shows nothing. Escape closes without marking the notice seen.
 * The settings check button can also open it with a fresh result (SHOW_RELEASE_NOTICE_EVENT).
 */
export default function ReleaseNoticeModal() {
  const { hasRole } = useAuth();
  const allowed = hasRole('admin') || hasRole('secretary');
  const [notice, setNotice] = useState<ReleaseNotice | null>(null);
  const [open, setOpen] = useState(true);
  const button = useRef<HTMLButtonElement>(null);
  const requested = useRef(false);

  useEffect(() => {
    if (!allowed || requested.current) return;
    requested.current = true;
    getReleaseNotice().then(setNotice).catch(() => setNotice(null));
  }, [allowed]);

  // The check button in settings hands over what it found, so the notice opens at once, even if it was closed before
  useEffect(() => {
    const show = (e: Event) => {
      const found = (e as CustomEvent<ReleaseNotice>).detail;
      if (!found?.updateAvailable) return;
      setNotice(found);
      setOpen(true);
    };
    window.addEventListener(SHOW_RELEASE_NOTICE_EVENT, show);
    return () => window.removeEventListener(SHOW_RELEASE_NOTICE_EVENT, show);
  }, []);

  const otherModalOpen = useOtherModalOpen(DIALOG_ID);
  const shown = notice ? noticeToShow(notice) : null;
  const visible = allowed && open && notice !== null && shown !== null && !otherModalOpen;

  useEffect(() => {
    if (!visible) return;
    // preventScroll: focusing the button at the bottom would scroll long notes past the title
    button.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible]);

  const acknowledge = useCallback(async () => {
    if (shown) await markReleaseNoticeSeen(shown.kind, shown.version).catch(() => undefined);
    setOpen(false);
  }, [shown]);

  if (!visible || !notice || !shown) return null;

  let title: string;
  let intro: React.ReactNode = null;
  let entries: NotesEntry[];
  let omitted = false;
  if (shown.kind === 'whats_new' && notice.whatsNew) {
    const { from, versions } = notice.whatsNew;
    title = `Ce este nou în versiunea ${notice.current}`;
    if (from && versions.length > 1) intro = <p className="text-lg text-slate-700">Ați trecut de la versiunea {from} la {notice.current}</p>;
    entries = versions;
  } else if (notice.updateAvailable) {
    const { latest, missing, olderVersionsOmitted } = notice.updateAvailable;
    title = `Versiune nouă disponibilă: ${latest}`;
    intro = (
      <>
        <p className="text-lg text-slate-700">Versiunea instalată: {notice.current}</p>
        {missing.length > 1 && <p className="text-lg text-slate-700">({versionsBehind(missing.length)} în urmă)</p>}
      </>
    );
    entries = missing.map(m => ({ version: m.version, date: formatReleaseDate(m.publishedAt), notes: m.notes }));
    omitted = olderVersionsOmitted;
  } else {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 sm:items-center">
      <div
        id={DIALOG_ID}
        role="dialog"
        aria-modal="true"
        aria-labelledby="release-notice-title"
        className="flex max-h-[90vh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-xl"
      >
        <h2 id="release-notice-title" className="text-xl font-semibold text-ink">{title}</h2>
        {intro && <div className="space-y-1">{intro}</div>}
        <ReleaseNotesList entries={entries} olderOmitted={omitted} />
        {shown.kind === 'update_available' && (
          <p className="text-lg text-slate-700">Actualizarea o face persoana care a instalat aplicația pe server.</p>
        )}
        <button ref={button} type="button" onClick={acknowledge} className="min-h-12 self-end rounded-xl bg-brand px-6 text-lg font-semibold text-white">
          Am înțeles
        </button>
      </div>
    </div>
  );
}
