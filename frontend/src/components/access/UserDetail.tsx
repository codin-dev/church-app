'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';
import { accessApi, type RoleSummaryDto, type UserDetailDto } from '@/lib/api/access';
import { initialsOf } from './roleStyle';
import UserRolesSection from './UserRolesSection';
import EffectiveAccessSection from './EffectiveAccessSection';
import AccountActionsSection from './AccountActionsSection';
import PanelTabs, { tabPanelProps } from './PanelTabs';
import HistorySection from '@/components/history/HistorySection';
import LinkMemberPicker from './LinkMemberPicker';
import AccountEmailSection from './AccountEmailSection';

interface Props {
  userId: number;
  currentUserId: number | undefined;
  roles: RoleSummaryDto[];
  /** Called after any change, so the list and the role cards refresh. */
  onChanged: () => void;
  onClose: () => void;
}

type Notice = { text: string; undo?: () => Promise<void> };

const UNDO_MS = 5000;
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Schimbarea nu a reușit.');

function lastLoginText(iso: string | null): string {
  if (!iso) return 'nu s-a conectat încă';
  return `ultima intrare: ${new Date(iso).toLocaleString('ro-RO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
}

export default function UserDetail({ userId, currentUserId, roles, onChanged, onClose }: Props) {
  const [user, setUser] = useState<UserDetailDto | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyRoleId, setBusyRoleId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [linking, setLinking] = useState(false);
  const [tab, setTab] = useState<'access' | 'history'>('access');
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setUser(null);
    setError('');
    setNotice(null);
    setTab('access');
    accessApi.getUser(userId).then(setUser).catch(e => setError(errorText(e)));
  }, [userId]);

  useEffect(() => () => { if (noticeTimer.current) clearTimeout(noticeTimer.current); }, []);

  const showNotice = useCallback((next: Notice) => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    setNotice(next);
    noticeTimer.current = setTimeout(() => setNotice(null), UNDO_MS);
  }, []);

  const applyRole = useCallback(async (role: RoleSummaryDto, on: boolean, offerUndo: boolean) => {
    setBusyRoleId(role.id);
    setError('');
    try {
      const updated = on ? await accessApi.assignRole(userId, role.id) : await accessApi.revokeRole(userId, role.id);
      setUser(updated);
      onChanged();
      const text = on ? `${updated.name} are acum rolul ${role.displayName}` : `${updated.name} nu mai are rolul ${role.displayName}`;
      showNotice(offerUndo ? { text, undo: () => applyRole(role, !on, false) } : { text });
    } catch (e) {
      // The switch shows the server's state, so it stays where it was.
      setNotice(null);
      setError(errorText(e));
    } finally {
      setBusyRoleId(null);
    }
  }, [userId, onChanged, showNotice]);

  const runAccountAction = async (action: 'reset' | 'sessions' | 'deactivate' | 'reactivate') => {
    setBusy(true);
    setError('');
    const call = {
      reset: () => accessApi.sendPasswordReset(userId),
      sessions: () => accessApi.revokeSessions(userId),
      deactivate: () => accessApi.deactivate(userId),
      reactivate: () => accessApi.reactivate(userId),
    }[action];
    const done = {
      reset: 'Linkul de resetare a fost trimis pe email.',
      sessions: 'Contul a fost deconectat de pe toate dispozitivele.',
      deactivate: 'Contul a fost dezactivat.',
      reactivate: 'Contul a fost reactivat.',
    }[action];
    try {
      setUser(await call());
      onChanged();
      showNotice({ text: done });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const linkMember = async (memberId: number) => {
    try {
      setUser(await accessApi.linkMember(userId, memberId));
      setLinking(false);
      onChanged();
      showNotice({ text: 'Contul a fost legat de fișa de membru.' });
    } catch (e) {
      setError(errorText(e));
    }
  };

  const changeEmail = async (email: string) => {
    setError('');
    try {
      setUser(await accessApi.changeEmail(userId, email));
      onChanged();
      showNotice({ text: `Emailul contului este acum ${email.trim().toLowerCase()}.` });
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    }
  };

  if (!user) {
    return (
      <div className="rounded-2xl border border-line bg-white p-6">
        {error ? <p role="alert" className="text-red-800">{error}</p> : <p className="text-slate-600">Se încarcă…</p>}
      </div>
    );
  }

  return (
    <section aria-labelledby="user-detail-name" className="flex flex-col gap-6 rounded-2xl border border-line bg-white p-5">
      <header className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-slate-200 font-bold text-slate-700">
          {initialsOf(user.name)}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="user-detail-name" className="text-xl font-semibold text-ink">{user.name}</h2>
          <p className="text-sm text-slate-600">
            <span className={user.isActive ? 'font-semibold text-emerald-700' : 'font-semibold text-slate-500'}>
              {user.isActive ? 'Activ' : 'Dezactivat'}
            </span>
            {' · '}{user.hasRealEmail ? user.email : 'fără email real'}
            {' · '}{lastLoginText(user.lastLoginAt)}
            {user.hasPasskey && ' · are passkey'}
          </p>
          {user.memberId ? (
            <Link href={`/dashboard/members/${user.memberId}`} className="mt-1 inline-block text-sm font-semibold text-brand hover:underline">
              → Fișa de membru
            </Link>
          ) : !linking && (
            <button type="button" onClick={() => setLinking(true)} className="mt-1 text-sm font-semibold text-brand hover:underline">
              Leagă de un membru
            </button>
          )}
          {linking && <LinkMemberPicker onPick={linkMember} onCancel={() => setLinking(false)} />}
        </div>
        <button type="button" onClick={onClose} aria-label="Închide fișa" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-red-800">{error}</p>}
      {notice && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-xl bg-ink px-4 py-3 text-white">
          <span>{notice.text}</span>
          {notice.undo && (
            <button
              type="button"
              onClick={() => { const undo = notice.undo!; setNotice(null); void undo(); }}
              className="font-semibold underline"
            >
              Anulează
            </button>
          )}
        </div>
      )}

      <PanelTabs
        label="Fișa contului"
        idPrefix={`user-${user.id}`}
        tabs={[{ key: 'access', label: 'Acces' }, { key: 'history', label: 'Istoric' }]}
        active={tab}
        onChange={setTab}
      />

      <div {...tabPanelProps(`user-${user.id}`, tab)} className="flex flex-col gap-6">
        {tab === 'access' ? (
          <>
            <UserRolesSection user={user} roles={roles} busyRoleId={busyRoleId} onToggle={(role, on) => applyRole(role, on, true)} />
            <EffectiveAccessSection user={user} />
            <AccountEmailSection user={user} onSave={changeEmail} />
            <AccountActionsSection user={user} isSelf={user.id === currentUserId} busy={busy} onAction={runAccountAction} />
          </>
        ) : (
          <HistorySection record="access/users" id={user.id} mode="tab" />
        )}
      </div>
    </section>
  );
}
