'use client';

import { confirmAction } from '@/components/feedback/feedback';
import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import ListPageHeader, { primaryButtonClass } from '@/components/ui/ListPageHeader';
import CommitteeRoleCard from '@/components/committee-roles/CommitteeRoleCard';
import { committeeRolesApi, CommitteeRoleItem, CommitteeRoleInput } from '@/lib/api/committeeRoles';

/** Settings → committee roles: the roles a committee member can hold. A role gives no access, it only says who does what. */
export default function CommitteeRolesPage() {
  const [roles, setRoles] = useState<CommitteeRoleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  /** Which card the last error belongs to: a role key, or 'new' */
  const [errorOn, setErrorOn] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      setRoles(await committeeRolesApi.list());
    } catch {
      setError('Rolurile nu au putut fi încărcate.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const fail = (on: string, message: string | undefined) => {
    setErrorOn(on);
    setError(message || 'Nu s-a putut salva. Încercați din nou.');
  };

  const save = async (current: CommitteeRoleItem | null, input: CommitteeRoleInput) => {
    setError(''); setErrorOn(null); setNotice('');
    try {
      const response = current ? await committeeRolesApi.update(current.key, input) : await committeeRolesApi.create(input);
      if (!response.success) return fail(current?.key ?? 'new', response.message);
      setNotice(current ? 'Rolul a fost salvat.' : 'Rolul a fost adăugat.');
      setAdding(false);
      await load();
    } catch (e) {
      fail(current?.key ?? 'new', e instanceof Error ? e.message : undefined);
    }
  };

  const remove = async (role: CommitteeRoleItem) => {
    if (!await confirmAction(`Ștergi rolul „${role.label}”?`, '', 'Șterge rolul', true)) return;
    setError(''); setErrorOn(null); setNotice('');
    try {
      const response = await committeeRolesApi.remove(role.key);
      if (!response.success) return fail(role.key, response.message);
      setNotice('Rolul a fost șters.');
      await load();
    } catch (e) {
      fail(role.key, e instanceof Error ? e.message : undefined);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-brand"></div>
      </div>
    );
  }

  return (
    <div>
      <ListPageHeader
        title="Roluri în comitete"
        subtitle="Rolurile pe care le pot avea membrii într-un comitet. Puteți redenumi un rol oricând: membrii îl păstrează. Un rol nu dă acces la nimic, doar spune cine ce face."
        actions={!adding && (
          <button type="button" onClick={() => { setAdding(true); setError(''); setErrorOn(null); }} className={primaryButtonClass}>
            <Plus className="h-5 w-5" aria-hidden="true" />
            Adaugă rol
          </button>
        )}
      />

      {notice && <p role="status" className="mb-4 rounded-xl bg-brand-50 px-4 py-3 text-brand-ink">{notice}</p>}
      {error && errorOn === null && <p role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-red-800">{error}</p>}

      <div className="space-y-4">
        {adding && (
          <CommitteeRoleCard
            role={null}
            error={errorOn === 'new' ? error : undefined}
            onSave={(input) => save(null, { ...input, sortOrder: input.sortOrder || roles.length + 1 })}
            onCancel={() => { setAdding(false); setError(''); setErrorOn(null); }}
          />
        )}
        {roles.length === 0 && !adding && (
          <div className="rounded-2xl border border-line bg-white p-8 text-center shadow-sm">
            <p className="text-slate-600">Nu există niciun rol. Adăugați primul rol ca să puteți forma comitete.</p>
          </div>
        )}
        {roles.map((role) => (
          <CommitteeRoleCard
            key={`${role.key}-${role.label}-${role.sortOrder}-${role.memberCount}`}
            role={role}
            error={errorOn === role.key ? error : undefined}
            onSave={(input) => save(role, input)}
            onDelete={() => remove(role)}
          />
        ))}
      </div>
    </div>
  );
}
