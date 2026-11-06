'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { accessApi, type InviteInput, type MemberOptionDto, type RoleSummaryDto } from '@/lib/api/access';

interface Props {
  roles: RoleSummaryDto[];
  onInvited: () => void;
  onClose: () => void;
}

type Mode = 'member' | 'standalone';

const inputClass = 'mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-white px-3 text-base';
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Invitația nu a putut fi trimisă.');

/** Creates an account and emails a link to choose a password. The admin never sees or sets a password. */
export default function InviteDialog({ roles, onInvited, onClose }: Props) {
  const [mode, setMode] = useState<Mode>('member');
  const [search, setSearch] = useState('');
  const [options, setOptions] = useState<MemberOptionDto[]>([]);
  const [member, setMember] = useState<MemberOptionDto | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [roleIds, setRoleIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<{ email: string; name: string } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (mode !== 'member' || member) return;
    const timer = setTimeout(() => {
      accessApi.membersWithoutAccount(search).then(setOptions).catch(() => setOptions([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [mode, member, search]);

  const pickMember = (m: MemberOptionDto) => {
    setMember(m);
    setEmail(m.email ?? '');
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    setMember(null);
    setEmail('');
    setError('');
  };

  const toggleRole = (id: number, on: boolean) => setRoleIds(ids => (on ? [...ids, id] : ids.filter(r => r !== id)));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const input: InviteInput = mode === 'member'
      ? { email: email.trim(), memberId: member!.id, roleIds }
      : { email: email.trim(), displayName: name.trim(), roleIds };
    try {
      await accessApi.invite(input);
      setSent({ email: input.email, name: mode === 'member' ? member!.name : input.displayName! });
      onInvited();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const ready = email.trim() !== '' && (mode === 'member' ? member !== null : name.trim() !== '');
  const tabClass = (on: boolean) => `min-h-11 flex-1 rounded-lg px-3 font-semibold ${on ? 'bg-white text-ink shadow-sm' : 'text-slate-600'}`;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="invite-title"
        onClick={e => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="invite-title" className="text-xl font-semibold text-ink">Invită un om</h2>
          <button type="button" onClick={onClose} aria-label="Închide" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {sent ? (
          <div className="flex flex-col gap-4">
            <p role="status" className="rounded-xl bg-emerald-50 p-4 text-emerald-900">
              Am trimis invitația pe {sent.email}. {sent.name} își va alege singur parola.
            </p>
            <button type="button" onClick={onClose} className="min-h-12 rounded-xl bg-brand px-4 font-semibold text-white">Gata</button>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4">
            <div role="tablist" className="flex gap-1 rounded-xl bg-slate-100 p-1">
              <button type="button" role="tab" aria-selected={mode === 'member'} onClick={() => switchMode('member')} className={tabClass(mode === 'member')}>
                Dintr-un membru
              </button>
              <button type="button" role="tab" aria-selected={mode === 'standalone'} onClick={() => switchMode('standalone')} className={tabClass(mode === 'standalone')}>
                Fără membru
              </button>
            </div>

            {mode === 'member' ? (
              member ? (
                <div className="flex items-center justify-between rounded-xl border border-line bg-slate-50 px-3 py-2">
                  <span className="font-semibold text-ink">{member.name}</span>
                  <button type="button" onClick={() => setMember(null)} className="text-sm font-semibold text-brand hover:underline">Alt membru</button>
                </div>
              ) : (
                <div>
                  <label htmlFor="invite-member-search" className="font-semibold text-ink">Caută membrul</label>
                  <input id="invite-member-search" type="search" value={search} onChange={e => setSearch(e.target.value)} className={inputClass} />
                  <ul className="mt-2 max-h-48 overflow-auto">
                    {options.map(m => (
                      <li key={m.id}>
                        <button type="button" onClick={() => pickMember(m)} className="w-full rounded-lg px-2 py-2 text-left hover:bg-slate-50">
                          <span className="font-semibold text-ink">{m.name}</span>
                          {m.email && <span className="ml-2 text-sm text-slate-500">{m.email}</span>}
                        </button>
                      </li>
                    ))}
                    {options.length === 0 && <li className="px-2 py-2 text-slate-600">Niciun membru fără cont nu se potrivește.</li>}
                  </ul>
                </div>
              )
            ) : (
              <div>
                <label htmlFor="invite-name" className="font-semibold text-ink">Numele</label>
                <input id="invite-name" value={name} onChange={e => setName(e.target.value)} className={inputClass} />
              </div>
            )}

            <div>
              <label htmlFor="invite-email" className="font-semibold text-ink">Email</label>
              <input id="invite-email" type="email" value={email} onChange={e => setEmail(e.target.value)} className={inputClass} />
              <p className="mt-1 text-sm text-slate-600">Primește pe email un link ca să își aleagă parola.</p>
            </div>

            <fieldset>
              <legend className="mb-1 font-semibold text-ink">Roluri</legend>
              <div className="flex flex-col gap-1">
                {roles.filter(role => role.key !== 'senior_pastor').map(role => {
                  const isMember = role.key === 'member';
                  return (
                    <label key={role.id} className="flex min-h-10 items-center gap-3 text-ink">
                      <input
                        type="checkbox"
                        checked={isMember || roleIds.includes(role.id)}
                        disabled={isMember}
                        onChange={e => toggleRole(role.id, e.target.checked)}
                        className="h-5 w-5"
                      />
                      {role.displayName}
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-red-800">{error}</p>}
            <button type="submit" disabled={!ready || busy} className="min-h-12 rounded-xl bg-brand px-4 font-semibold text-white disabled:opacity-50">
              {busy ? 'Se trimite…' : 'Trimite invitația'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
