'use client';

import { confirmAction } from '@/components/feedback/feedback';
import { useCallback, useEffect, useState } from 'react';
import ListPageHeader from '@/components/ui/ListPageHeader';
import MemberTagRow from '@/components/members/tags/MemberTagRow';
import { memberTagApi } from '@/lib/memberTagApi';
import { MemberTag } from '@/types';

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Nu s-a putut salva. Încercați din nou.');

/** Settings → member tags: rename or delete the tags put on members. New tags are made from a member. */
export default function MemberTagsPage() {
  const [tags, setTags] = useState<MemberTag[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      setTags((await memberTagApi.list()).data ?? []);
    } catch {
      setError('Etichetele nu au putut fi încărcate.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const rename = async (tag: MemberTag, name: string) => {
    setError(''); setNotice('');
    try {
      await memberTagApi.rename(tag.id, name);
      setNotice('Eticheta a fost redenumită.');
      await load();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    }
  };

  const remove = async (tag: MemberTag) => {
    const detail = tag.memberCount > 0
      ? `Eticheta va dispărea din ${tag.memberCount === 1 ? 'fișa unui membru' : `fișele a ${tag.memberCount} membri`}.`
      : '';
    if (!await confirmAction(`Ștergi eticheta „${tag.name}”?`, detail, 'Șterge eticheta', true)) return;
    setError(''); setNotice('');
    try {
      await memberTagApi.remove(tag.id);
      setNotice('Eticheta a fost ștearsă.');
      await load();
    } catch (e) {
      setError(errorText(e));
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
        title="Etichete membri"
        subtitle="Etichetele pe care le puneți pe membri, ca să-i găsiți ușor în listă și la export. Etichete noi se creează din fișa membrului sau din lista de membri. Membrii nu își văd etichetele."
      />

      {notice && <p role="status" className="mb-4 rounded-xl bg-brand-50 px-4 py-3 text-brand-ink">{notice}</p>}
      {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-red-800">{error}</p>}

      <ul className="divide-y divide-line rounded-2xl border border-line bg-white shadow-sm">
        {tags.map(tag => (
          <MemberTagRow key={`${tag.id}-${tag.name}`} tag={tag} onRename={name => rename(tag, name)} onDelete={() => remove(tag)} />
        ))}
      </ul>
    </div>
  );
}
