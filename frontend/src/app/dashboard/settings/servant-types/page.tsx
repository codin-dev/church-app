'use client';

import { confirmAction } from '@/components/feedback/feedback';
import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import ListPageHeader, { primaryButtonClass } from '@/components/ui/ListPageHeader';
import ServantTypeCard from '@/components/servant-types/ServantTypeCard';
import { servantTypesApi, ServantType, ServantTypeInput } from '@/lib/api/servantTypes';

/** Settings → servant types: the positions a member can hold and what each one allows. */
export default function ServantTypesPage() {
  const [types, setTypes] = useState<ServantType[]>([]);
  const [loading, setLoading] = useState(true);
  const [canManageLeaders, setCanManageLeaders] = useState(false);
  const [roleName, setRoleName] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  /** Which card the last error belongs to: a type id, or 'new' */
  const [errorOn, setErrorOn] = useState<number | 'new' | null>(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      setTypes(await servantTypesApi.list());
      const access = await servantTypesApi.access();
      setCanManageLeaders(access.canManageLeaders);
      setRoleName(access.leaderRoleName);
    } catch {
      setError('Tipurile de slujitori nu au putut fi încărcate.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const fail = (on: number | 'new', message: string | undefined) => {
    setErrorOn(on);
    setError(message || 'Nu s-a putut salva. Încercați din nou.');
  };

  const save = async (current: ServantType | null, input: ServantTypeInput) => {
    setError(''); setErrorOn(null); setNotice('');
    try {
      const response = current ? await servantTypesApi.update(current.id, input) : await servantTypesApi.create(input);
      if (!response.success) return fail(current?.id ?? 'new', response.message);
      setNotice(current ? 'Tipul a fost salvat.' : 'Tipul a fost adăugat.');
      setAdding(false);
      await load();
    } catch (e) {
      fail(current?.id ?? 'new', e instanceof Error ? e.message : undefined);
    }
  };

  const remove = async (type: ServantType) => {
    if (!await confirmAction(`Ștergi tipul de slujire „${type.name}”?`, '', 'Șterge tipul', true)) return;
    setError(''); setErrorOn(null); setNotice('');
    try {
      const response = await servantTypesApi.remove(type.id);
      if (!response.success) return fail(type.id, response.message);
      setNotice('Tipul a fost șters.');
      await load();
    } catch (e) {
      fail(type.id, e instanceof Error ? e.message : undefined);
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
        title="Tipuri de slujitori"
        subtitle="Pozițiile pe care le pot avea membrii în biserică și ce îngăduie fiecare. Puteți redenumi un tip oricând: slujitorii îl păstrează."
        actions={!adding && (
          <button type="button" onClick={() => { setAdding(true); setError(''); setErrorOn(null); }} className={primaryButtonClass}>
            <Plus className="h-5 w-5" aria-hidden="true" />
            Adaugă tip
          </button>
        )}
      />

      {notice && <p role="status" className="mb-4 rounded-xl bg-brand-50 px-4 py-3 text-brand-ink">{notice}</p>}
      {error && errorOn === null && <p role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-red-800">{error}</p>}

      <div className="space-y-4">
        {adding && (
          <ServantTypeCard
            type={null}
            canManageLeaders={canManageLeaders}
            roleName={roleName}
            error={errorOn === 'new' ? error : undefined}
            onSave={(input) => save(null, { ...input, sortOrder: input.sortOrder || types.length + 1 })}
            onCancel={() => { setAdding(false); setError(''); setErrorOn(null); }}
          />
        )}
        {types.length === 0 && !adding && (
          <div className="rounded-2xl border border-line bg-white p-8 text-center shadow-sm">
            <p className="text-slate-600">Nu există niciun tip de slujitor. Adăugați primul tip ca să puteți desemna slujitori.</p>
          </div>
        )}
        {types.map((type) => (
          <ServantTypeCard
            key={`${type.id}-${JSON.stringify(type)}`}
            type={type}
            canManageLeaders={canManageLeaders}
            roleName={roleName}
            error={errorOn === type.id ? error : undefined}
            onSave={(input) => save(type, input)}
            onDelete={() => remove(type)}
          />
        ))}
      </div>
    </div>
  );
}
