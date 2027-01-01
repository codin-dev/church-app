'use client';

import Link from 'next/link';
import { useState, useEffect } from 'react';
import { singingApi, Singer } from '@/lib/api/singing';
import { confirmAction, notify } from '@/components/feedback/feedback';
import MemberFormModal from './components/MemberFormModal';

export default function SingersPage() {
  const [singers, setSingers] = useState<Singer[]>([]);
  const [editing, setEditing] = useState<Singer | null>();
  const [loading, setLoading] = useState(true);
  async function load() {
    try { setSingers((await singingApi.singers()).data ?? []); }
    catch { notify.error('Nu am putut încărca lista cântăreților.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function save(s: Omit<Singer, 'member_name'>) {
    try {
      await singingApi.saveSinger(s);
      setEditing(undefined);
      await load();
    } catch { notify.error('Nu am putut salva cântărețul.'); }
  }

  async function remove(s: Singer) {
    if (!await confirmAction('Scoți din listă persoana selectată?', s.member_name + ' rămâne în programările salvate.', 'Scoate din listă', true)) return;
    try { await singingApi.removeSinger(s.member_id); await load(); }
    catch { notify.error('Nu am putut actualiza lista.'); }
  }

  return <main className="max-w-5xl mx-auto">
    <Link href="/dashboard/cantari/programari" className="inline-flex min-h-11 items-center text-sm text-brand-ink hover:underline">
      ← Înapoi la programări
    </Link>
    <div className="flex items-center flex-wrap gap-4 justify-between mb-6">
      <div>
        <h1 className="font-display font-semibold text-3xl text-ink">Cântăreți și instrumentiști</h1>
        <p className="text-sm text-slate-600 mt-1">Alege unul sau mai multe roluri și serviciile la care poate participa fiecare.</p>
      </div>
      <button className="bg-brand rounded-xl px-4 min-h-12 text-white font-semibold text-sm" onClick={() => setEditing(null)}>+ Adaugă persoană</button>
    </div>
    <div className="bg-white rounded-2xl border border-line divide-y divide-slate-100">
      {loading ? <p className="p-5">Se încarcă…</p> : !singers.length && <p className="p-5">Alege prima persoană din lista membrilor.</p>}
      {singers.map(s => <div key={s.member_id} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] items-center p-4 text-sm">
        <div><strong className="text-base text-ink">{s.member_name}</strong>
          <p className="text-slate-600 mt-1">{[s.lead && 'Voce principală', s.backup && 'Voce de fundal', s.organ && 'Acompaniament'].filter(Boolean).join(' · ')}</p>
        </div>
        <span className={s.service_restriction === 'none' ? 'text-amber-900' : 'text-slate-700'}>
          {s.service_restriction === 'none' ? 'Verifică disponibilitatea' : s.service_restriction === 'Dimineata' ? 'Doar dimineața' :
            s.service_restriction === 'Seara' ? 'Doar seara' : 'Dimineața și seara'}
        </span>
        <div className="flex gap-4">
          <button className="text-brand-ink min-h-11 font-medium" onClick={() => setEditing(s)}>Modifică</button>
          <button className="text-red-700 min-h-11" onClick={() => remove(s)}>Scoate din listă</button>
        </div>
      </div>)}
    </div>
    <a className="inline-block mt-5 text-brand-ink font-medium" href="/dashboard/cantari/programari/new">Programare nouă →</a>
    <MemberFormModal isOpen={editing !== undefined} onClose={() => setEditing(undefined)} onSave={save}
      existingMember={editing} existingMemberIds={singers.map(s => s.member_id)}/>
  </main>;
}
