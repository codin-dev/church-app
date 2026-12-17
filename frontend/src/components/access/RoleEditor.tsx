'use client';

import { Dialog } from '@/components/feedback/Dialog';
import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { accessApi, type RoleDetailDto, type ZoneGroup, type ZonesDto } from '@/lib/api/access';
import { peopleCount } from '@/lib/access';
import ZoneRow from './ZoneRow';
import RoleSaveConfirm, { permissionChange } from './RoleSaveConfirm';
import HistorySection from '@/components/history/HistorySection';
import PanelTabs, { tabPanelProps } from './PanelTabs';

interface Props {
  roleId: number | 'new';
  zones: ZonesDto | null;
  /** Called after any saved change, so the cards and the list refresh. */
  onSaved: () => void;
  /** Opens another role in the editor (a copy, or a role just created). */
  onOpen: (id: number) => void;
  onClose: () => void;
}

type Draft = Pick<RoleDetailDto, 'displayName' | 'description' | 'permissions'>;

const NEW_ROLE: RoleDetailDto = {
  id: 0, key: '', displayName: '', description: null, isSystem: false, isAdmin: false, userCount: 0,
  sampleUsers: [], summary: '', permissions: ['view_certificates'], zones: [],
};
const inputClass = 'min-h-12 w-full rounded-xl border border-line-strong bg-white px-3 text-base disabled:bg-slate-50 disabled:text-slate-500';
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Schimbarea nu a reușit.');

export default function RoleEditor({ roleId, zones, onSaved, onOpen, onClose }: Props) {
  const [role, setRole] = useState<RoleDetailDto | null>(roleId === 'new' ? NEW_ROLE : null);
  const [draft, setDraft] = useState<Draft>(NEW_ROLE);
  const [confirming, setConfirming] = useState<'save' | 'delete' | null>(null);
  const [tab, setTab] = useState<'edit' | 'history'>('edit');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (roleId === 'new') return;
    accessApi.getRole(roleId).then(r => { setRole(r); setDraft(r); }).catch(e => setError(errorText(e)));
  }, [roleId]);

  const change = useMemo(
    () => permissionChange(zones?.zones ?? [], role?.permissions ?? [], draft.permissions),
    [zones, role, draft.permissions],
  );

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setNotice('');
    try { await work(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); setConfirming(null); }
  };

  const save = () => run(async () => {
    const input = { displayName: draft.displayName.trim(), description: draft.description?.trim() || null, permissions: draft.permissions };
    if (roleId === 'new') {
      const created = await accessApi.createRole(input);
      onSaved();
      onOpen(created.id);
      return;
    }
    const saved = await accessApi.updateRole(roleId, input);
    setRole(saved);
    setDraft(saved);
    onSaved();
    setNotice('Rolul a fost salvat.');
  });

  const requestSave = () => {
    const changesPeople = change.gained.length + change.lost.length > 0;
    if (roleId !== 'new' && role && role.userCount > 0 && changesPeople) setConfirming('save');
    else void save();
  };

  const duplicate = () => run(async () => {
    const copy = await accessApi.duplicateRole(roleId as number);
    onSaved();
    onOpen(copy.id);
  });

  const remove = () => run(async () => {
    await accessApi.deleteRole(roleId as number);
    onSaved();
    onClose();
  });

  if (!role || !zones) {
    return (
      <div className="rounded-2xl border border-line bg-white p-6">
        {error ? <p role="alert" className="text-red-800">{error}</p> : <p className="text-slate-600">Se încarcă…</p>}
      </div>
    );
  }

  const isNew = roleId === 'new';
  const groups = (Object.keys(zones.groupLabels) as ZoneGroup[])
    .map(group => ({ group, items: zones.zones.filter(z => z.group === group) }))
    .filter(g => g.items.length > 0);

  return (
    <section aria-label={isNew ? 'Rol nou' : `Rolul ${role.displayName}`} className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-5">
      <header className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {role.isAdmin ? (
            <h2 className="text-xl font-semibold text-ink">{role.displayName}</h2>
          ) : (
            <>
              <input
                aria-label="Numele rolului"
                placeholder="Numele rolului"
                value={draft.displayName}
                disabled={role.isSystem}
                onChange={e => setDraft(d => ({ ...d, displayName: e.target.value }))}
                className={`${inputClass} text-lg font-semibold`}
              />
              <input
                aria-label="Descrierea rolului"
                placeholder="Pe scurt, cine are rolul (opțional)"
                value={draft.description ?? ''}
                disabled={role.isSystem}
                onChange={e => setDraft(d => ({ ...d, description: e.target.value }))}
                className={inputClass}
              />
            </>
          )}
          {!isNew && (
            <p className="text-sm text-slate-600">
              {role.userCount === 0 ? 'Nimeni nu are rolul încă' : `${peopleCount(role.userCount)} cu acest rol`}
              {role.sampleUsers.length > 0 && `: ${role.sampleUsers.map(u => u.name).join(', ')}${role.userCount > role.sampleUsers.length ? '…' : ''}`}
            </p>
          )}
        </div>
        <button type="button" onClick={onClose} aria-label="Închide editorul" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      {!isNew && (
        <PanelTabs
          label="Rolul"
          idPrefix={`role-${role.id}`}
          tabs={[{ key: 'edit', label: 'Permisiuni' }, { key: 'history', label: 'Istoric' }]}
          active={tab}
          onChange={setTab}
        />
      )}

      <div {...(isNew ? {} : tabPanelProps(`role-${role.id}`, tab))} className="flex flex-col gap-4">
        {tab === 'history' ? (
          <HistorySection record="access/roles" id={role.id} mode="tab" />
        ) : role.isAdmin ? (
          <p className="rounded-xl bg-red-50 px-4 py-3 font-semibold text-red-900">Acces complet — nu se poate restrânge</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy || !draft.displayName.trim()} onClick={requestSave} className="min-h-12 rounded-xl bg-brand px-5 font-semibold text-white disabled:opacity-50">
                Salvează
              </button>
              {!isNew && (
                <button type="button" disabled={busy} onClick={duplicate} className="min-h-12 rounded-xl border border-line-strong bg-white px-4 font-semibold text-slate-800 hover:bg-slate-50">
                  Duplică
                </button>
              )}
              {!isNew && !role.isSystem && (
                <button type="button" disabled={busy} onClick={() => setConfirming('delete')} className="min-h-12 rounded-xl border border-red-200 bg-white px-4 font-semibold text-red-700 hover:bg-red-50">
                  Șterge
                </button>
              )}
            </div>

            {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-red-800">{error}</p>}
            {notice && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2.5 text-emerald-900">{notice}</p>}
            {confirming === 'save' && (
              <RoleSaveConfirm userCount={role.userCount} change={change} busy={busy} onConfirm={() => void save()} onCancel={() => setConfirming(null)} />
            )}
            {confirming === 'delete' && (
              <Dialog onDismiss={() => setConfirming(null)} busy={busy}>
                <div className="max-w-md p-6">
                  <h2 className="mb-3">Confirmă ștergerea</h2>
                  <p>{peopleCount(role.userCount)} {role.userCount === 1 ? 'va' : 'vor'} pierde acest rol.</p>
                  <div data-actions className="mt-5 flex flex-wrap gap-3">
                    <button type="button" data-dismiss data-initial-focus className="min-h-12 rounded-xl border border-line-strong bg-white px-4 font-semibold text-slate-800">
                      Renunță
                    </button>
                    <button type="button" disabled={busy} onClick={() => void remove()} className="min-h-12 rounded-xl bg-red-700 px-4 font-semibold text-white disabled:opacity-50">
                      Da, șterge
                    </button>
                  </div>
                </div>
              </Dialog>
            )}

            {groups.map(({ group, items }) => (
              <div key={group} className="overflow-hidden rounded-xl border border-line">
                <h3 className="border-b border-line bg-slate-50 px-4 py-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
                  {zones.groupLabels[group]}
                </h3>
                <ul>
                  {items.map(zone => (
                    <ZoneRow
                      key={zone.key}
                      zone={zone}
                      permissions={draft.permissions}
                      descriptions={zones.descriptions}
                      onChange={permissions => setDraft(d => ({ ...d, permissions }))}
                    />
                  ))}
                </ul>
              </div>
            ))}
            <p className="text-sm text-slate-600">
              <strong>Nimic</strong>: nu vede zona · <strong>Vede</strong>: doar citește · <strong>Editează</strong>: adaugă și modifică · <strong>Complet</strong>: tot, inclusiv șterge.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
