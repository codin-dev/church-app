'use client';

import { Suspense, useCallback, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowUpRight, House, MapPinCheck, MapPinned, Users, type LucideIcon } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import OccupantPanel from './OccupantPanel';
import MemberSearch from './MemberSearch';
import FocusedMemberPanel from './FocusedMemberPanel';
import { communityMapPath, mapMemberId } from '@/lib/communityMap';
import { useMemberFocus } from './useMemberFocus';
import { useLiveMap, type Mode } from './useLiveMap';

const MapCanvas = dynamic(() => import('./MapCanvas'), { ssr: false, loading: () => <Loading/> });

function Loading() {
  return <div role="status" className="grid h-full place-items-center text-ink-soft">Se încarcă harta…</div>;
}

export default function CommunityMapPage() {
  const { hasPermission } = useAuth();
  if (!hasPermission('view_community_map')) return <p role="alert">Nu ai acces la harta comunității.</p>;
  const precise = hasPermission('view_members') && hasPermission('view_map_locations');
  return <Suspense fallback={<Loading/>}>
    <CommunityMap key={String(precise)} precise={precise} canEdit={hasPermission('edit_members')}/>
  </Suspense>;
}

function CommunityMap({ precise, canEdit }: { precise: boolean; canEdit: boolean }) {
  const params = useSearchParams();
  const router = useRouter();
  const memberId = precise ? mapMemberId(params.get('memberId')) : null;
  const { snapshot, failed, retry } = useLiveMap(precise);
  const [mode, setMode] = useState<Mode>('people');
  const [selected, select] = useState<number | null>(null);
  const [focusRequest, requestFocus] = useState(0);
  const directory = snapshot && 'points' in snapshot ? snapshot : null;
  const overview = snapshot && 'cells' in snapshot ? snapshot : null;
  const focus = useMemberFocus(memberId, directory);
  const points = directory?.points ?? [];
  const sum = (field: Mode | 'uncertain') => points.reduce((total, point) => total + point[field], 0);
  const active = points.find(p => p.id === selected);
  const populated = points.length > 0 || !!overview?.cells.length || !!focus.target;
  const closeFocus = useCallback(() => router.replace(communityMapPath, { scroll: false }), [router]);
  const selectPoint = useCallback((id: number | null) => {
    if (memberId && id === focus.point?.id) return;
    if (memberId && id !== null) closeFocus();
    select(id);
  }, [memberId, focus.point?.id, closeFocus]);

  function toggle(value: Mode, title: string, Icon: LucideIcon) {
    return <button aria-pressed={mode === value} onClick={() => setMode(value)}
      className={'flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-sm font-semibold sm:px-4 ' +
        (mode === value ? 'bg-brand text-white shadow-sm' : 'text-ink-soft hover:bg-ground')}>
      <Icon size={17}/>{title}<span className="ml-1 tabular-nums">{directory ? sum(value) : '–'}</span>
    </button>;
  }

  return <div className="mx-auto max-w-[1800px] text-ink">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight">Harta comunității</h1>
        <p className="mt-1 text-sm text-ink-soft">{precise ? 'Persoane active cu poziție la număr stradal sau confirmată manual.'
          : 'Distribuția pe zone. Sunt vizibile doar zonele cu cel puțin cinci adrese distincte.'}</p>
      </div>
      {precise && <Link href="/dashboard/community-map/address-quality"
        className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line-strong bg-surface px-3 py-2 text-sm font-semibold text-brand-ink hover:bg-brand-50">
        <MapPinCheck size={18}/> Calitatea adreselor <ArrowUpRight size={15}/>
      </Link>}
    </div>

    <section className="rounded-2xl border border-line bg-surface shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-t-2xl border-b border-line p-3 sm:px-5">
        {precise ? <div role="group" aria-label="Ce numărăm pe hartă" className="flex w-full rounded-2xl border border-line p-1 sm:w-auto">
          {toggle('people', 'Persoane', Users)}
          {toggle('households', 'Gospodării', House)}
        </div> : <h2 className="py-2 font-semibold">{overview?.visibleCount ?? '–'} persoane în zonele vizibile</h2>}
        {precise && !failed && <MemberSearch onSelect={() => { select(null); requestFocus(value => value + 1); }}/>}
        {snapshot && <span className="flex items-center gap-2 text-sm text-ink-soft">
          <span className="size-2 rounded-full bg-emerald-500 ring-4 ring-emerald-100"/>Actualizare automată
        </span>}
      </div>

      <div className="relative isolate overflow-hidden h-[clamp(390px,calc(100dvh-23rem),900px)] bg-ground sm:h-[clamp(460px,calc(100dvh-21rem),960px)]">
        {failed ? <div className="grid h-full place-content-center justify-items-center gap-3 p-6 text-center">
          <p role="alert">Harta nu poate fi actualizată. Verifică accesul și conexiunea.</p>
          <button onClick={retry} className="rounded-xl bg-brand px-4 py-2 text-white">Încearcă din nou</button>
        </div> : !snapshot ? <Loading/> : populated ? <>
          <MapCanvas data={snapshot} mode={mode} focus={focus.target} focusKey={memberId ? `${memberId}:${focusRequest}` : null} onSelect={selectPoint}/>
          {!memberId && active && <OccupantPanel key={active.id} point={active} close={() => select(null)}/>}
        </> : <div className="grid h-full place-content-center justify-items-center gap-3 p-6 text-center">
          <MapPinned size={40} className="text-ink-muted"/>
          <h2 className="font-display text-2xl font-semibold">{precise ? 'Nicio poziție precisă încă' : 'Nicio zonă de afișat'}</h2>
          <p className="max-w-md text-sm text-ink-soft">{precise
            ? 'Verifică adresele lipsă sau aproximative. Pozițiile noi vor apărea automat aici.'
            : 'Zonele cu prea puține adrese sunt ascunse pentru a proteja identitatea persoanelor.'}</p>
        </div>}
        {memberId && directory && <FocusedMemberPanel key={memberId} member={focus.member} point={focus.point}
          failed={focus.failed} canEdit={canEdit} close={closeFocus} refresh={retry}/>}
        {precise && params.has('memberId') && !memberId && <p role="alert"
          className="absolute bottom-7 left-3 rounded-lg bg-surface p-3 text-sm">Linkul către membru este invalid.</p>}
      </div>

      {directory && <footer className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line px-4 py-3 text-sm text-ink-soft">
        <span className="flex items-center gap-2"><span className="size-3 rounded-full bg-teal-700 ring-2 ring-teal-200"/>Grup de poziții</span>
        <span className="flex items-center gap-2"><span className="size-3 rounded-full bg-[#21456b] ring-1 ring-line-strong"/>Poziție individuală</span>
        {mode === 'households' && <span className="flex items-center gap-2"><span className="size-3 rounded-full bg-amber-700"/>{sum('uncertain')} de verificat</span>}
        <Link className="font-medium text-brand-ink hover:underline sm:ml-auto" href="/dashboard/community-map/address-quality">
          Fără poziție precisă · {directory.unplaced}
        </Link>
      </footer>}
    </section>
    {directory && <p className="mt-3 text-sm text-ink-soft">{mode === 'people'
      ? 'Selectează un grup pentru a apropia harta sau un pin pentru a vedea cine locuiește acolo.'
      : 'Gospodăriile sunt estimate după adresă, inclusiv bloc, scară și apartament. Cazurile incerte sunt numărate separat.'}</p>}
  </div>;
}
