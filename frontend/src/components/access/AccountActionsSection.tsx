import { Dialog } from '@/components/feedback/Dialog';
import { useState } from 'react';
import Link from 'next/link';
import type { UserDetailDto } from '@/lib/api/access';

type Action = 'reset' | 'sessions' | 'deactivate' | 'reactivate';

interface Props {
  user: UserDetailDto;
  isSelf: boolean;
  busy: boolean;
  onAction: (action: Action) => void;
}

const buttonClass = 'min-h-12 w-full rounded-xl border px-4 text-left font-semibold transition disabled:opacity-50';

/** Account actions. Nobody sees or sets anyone's password: the reset link goes to the person by email. */
export default function AccountActionsSection({ user, isSelf, busy, onAction }: Props) {
  const [confirming, setConfirming] = useState<Action | null>(null);
  const confirmText: Partial<Record<Action, { text: string; yes: string }>> = {
    deactivate: { text: `${user.name} nu va mai putea intra în aplicație. Datele și rolurile rămân.`, yes: 'Da, dezactivează' },
    sessions: { text: `${user.name} va trebui să se autentifice din nou pe toate dispozitivele.`, yes: 'Da, deconectează' },
  };
  const run = (action: Action) => (confirmText[action] ? setConfirming(action) : onAction(action));

  return (
    <section aria-labelledby="user-account-heading">
      <h3 id="user-account-heading" className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">Cont</h3>
      {confirming ? (
        <Dialog onDismiss={() => setConfirming(null)} busy={busy}>
          <div className="max-w-md p-6">
            <h2 className="mb-3">Confirmare</h2>
            <p className="text-ink-soft">{confirmText[confirming]!.text}</p>
            <div data-actions className="mt-5 flex flex-wrap gap-3">
              <button type="button" data-dismiss data-initial-focus className="min-h-12 rounded-xl border border-line-strong bg-white px-4 font-semibold text-slate-800">
                Renunță
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => { onAction(confirming); setConfirming(null); }}
                className="min-h-12 rounded-xl bg-red-700 px-4 font-semibold text-white hover:bg-red-800 disabled:opacity-50"
              >
                {confirmText[confirming]!.yes}
              </button>
            </div>
          </div>
        </Dialog>
      ) : (
        <div className="flex flex-col gap-2">
          {user.hasRealEmail && user.isActive && (
            <button type="button" disabled={busy} onClick={() => run('reset')} className={`${buttonClass} border-line-strong bg-white text-slate-800 hover:bg-slate-50`}>
              Trimite link de resetare parolă
            </button>
          )}
          {user.isActive && (
            <button type="button" disabled={busy} onClick={() => run('sessions')} className={`${buttonClass} border-line-strong bg-white text-slate-800 hover:bg-slate-50`}>
              Deconectează de pe toate dispozitivele
            </button>
          )}
          {user.isActive && !isSelf && (
            <button type="button" disabled={busy} onClick={() => run('deactivate')} className={`${buttonClass} border-red-200 bg-white text-red-700 hover:bg-red-50`}>
              Dezactivează contul
            </button>
          )}
          {user.pendingApproval && (
            <Link href="/dashboard/account-claims" className={`${buttonClass} border-line-strong bg-white text-slate-800 hover:bg-slate-50`}>
              Așteaptă aprobarea: vezi Cereri de activare
            </Link>
          )}
          {!user.isActive && !user.pendingApproval && (
            <button type="button" disabled={busy} onClick={() => run('reactivate')} className={`${buttonClass} border-line-strong bg-white text-slate-800 hover:bg-slate-50`}>
              Reactivează contul
            </button>
          )}
        </div>
      )}
    </section>
  );
}
