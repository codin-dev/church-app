'use client';

import { Suspense, useCallback, useId, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowLeft, ArrowUpRight, Church, Grid2X2, House, MapPinCheck, MapPinned, SlidersHorizontal, Users, type LucideIcon } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import OccupantPanel from './OccupantPanel';
import MemberSearch from './MemberSearch';
import FocusedMemberPanel from './FocusedMemberPanel';
import { communityMapPath, mapMemberId } from '@/lib/communityMap';
import { useMemberFocus } from './useMemberFocus';
import MapFilterControls from './MapFilterControls';
import { countFilters, emptyFilters, type MapFilters } from './filters';
import { cellKey, densityBands, type CellPosition } from './density';
import DensityAddressPanel from './DensityAddressPanel';
import NearbyPanel from './NearbyPanel';
import GeocodingAttribution from './address-quality/GeocodingAttribution';
import ChurchLocationDialog from './ChurchLocationDialog';
import { useNearby, type NearbyQuery } from './useNearby';
import type { Point } from './address-quality/quality';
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
    <CommunityMap key={String(precise)} precise={precise} canEdit={hasPermission('edit_members')}
      canConfigure={hasPermission('manage_settings')}/>
  </Suspense>;
}

function CommunityMap({ precise, canEdit, canConfigure }: { precise: boolean; canEdit: boolean; canConfigure: boolean }) {
  const params = useSearchParams();
  const router = useRouter();
  const memberId = precise ? mapMemberId(params.get('memberId')) : null;
  const [filters, setFilters] = useState<MapFilters>(emptyFilters);
  const [nearbyQuery, setNearbyQuery] = useState<NearbyQuery | null>(null);
  const [churchEditor, setChurchEditor] = useState<{ initial?: Point; fallback?: Point }>();
  const { snapshot, filtering, failed, retry } = useLiveMap(precise, filters);
  const [showDensity, setShowDensity] = useState(false);
  const [selectedCell, selectCell] = useState<CellPosition | null>(null);
  const density = showDensity && !memberId && !nearbyQuery;
  const filterCount = countFilters(filters);
  const filtersId = useId();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const busy = filtering && !failed;
  const [mode, setMode] = useState<Mode>('people');
  const [selected, select] = useState<number | null>(null);
  const [focusRequest, requestFocus] = useState(0);
  const directory = snapshot && 'points' in snapshot ? snapshot : null;
  const overview = snapshot && 'cells' in snapshot ? snapshot : null;
  const focus = useMemberFocus(memberId, busy ? null : directory);
  const nearby = useNearby(nearbyQuery, busy ? null : directory);
  const points = directory?.points ?? [];
  const sum = (field: Mode | 'uncertain') => points.reduce((total, point) => total + point[field], 0);
  const active = points.find(p => p.id === selected);
  const populated = points.length > 0 || !!overview?.cells.length || !!focus.target || !!nearby?.data?.origin;
  const closeFocus = useCallback(() => router.replace(communityMapPath, { scroll: false }), [router]);
  const selectPoint = useCallback((id: number | null) => {
    if (memberId && id === focus.point?.id) return;
    if (memberId && id !== null) closeFocus();
    select(id);
  }, [memberId, focus.point?.id, closeFocus]);

  const openNearby = (id: number) => setNearbyQuery({ memberId: id, radius: 2000 });

  function changeFilters(next: MapFilters) {
    if (memberId) closeFocus();
    select(null);
    setFilters(next);
  }

  function toggle(value: Mode, title: string, Icon: LucideIcon) {
    return <button aria-pressed={mode === value} onClick={() => setMode(value)}
      className={'flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-sm font-semibold sm:px-4 ' +
        (mode === value ? 'bg-brand text-white shadow-sm' : 'text-ink-soft hover:bg-ground')}>
      <Icon size={17}/>{title}<span className="ml-1 tabular-nums">{directory && !busy ? sum(value) : '–'}</span>
    </button>;
  }

  return <div className="mx-auto max-w-[1800px] text-ink">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight">Harta comunității</h1>
        <p className="mt-1 text-sm text-ink-soft">{precise ? 'Persoane active cu poziție la număr stradal sau confirmată manual.'
          : 'Distribuția pe zone. Sunt vizibile doar zonele cu cel puțin cinci adrese distincte.'}</p>
      </div>
      {precise && <div className="flex flex-wrap gap-2">
        <button aria-pressed={!!nearbyQuery && nearbyQuery.memberId === undefined}
          onClick={() => setNearbyQuery({ radius: 20000 })}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line-strong bg-surface px-3 py-2 text-sm font-semibold text-brand-ink hover:bg-brand-50">
          <Church size={18}/> Distanțe față de biserică
        </button>
        <Link href="/dashboard/community-map/address-quality"
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line-strong bg-surface px-3 py-2 text-sm font-semibold text-brand-ink hover:bg-brand-50">
          <MapPinCheck size={18}/> Calitatea adreselor <ArrowUpRight size={15}/>
        </Link>
      </div>}
    </div>

    <section className="rounded-2xl border border-line bg-surface shadow-sm">
      {nearbyQuery ? <div className="border-b border-line px-3 py-2 sm:px-5">
        <button onClick={() => setNearbyQuery(null)}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-brand-ink hover:bg-ground">
          <ArrowLeft size={17}/> Înapoi la harta comunității
        </button>
      </div> : <div className="flex flex-wrap items-center gap-3 rounded-t-2xl border-b border-line p-3 sm:px-5">
        {precise ? <div role="group" aria-label="Ce numărăm pe hartă" className="flex w-full rounded-2xl border border-line p-1 sm:w-auto">
          {toggle('people', 'Persoane', Users)}
          {toggle('households', 'Gospodării', House)}
        </div> : <h2 className="py-2 font-semibold">{overview?.visibleCount ?? '–'} persoane în zonele vizibile</h2>}
        <button type="button" aria-pressed={density}
          onClick={() => {
            if (memberId) closeFocus();
            select(null);
            selectCell(null);
            setShowDensity(!density);
          }}
          className={'inline-flex min-h-11 items-center gap-2 rounded-xl border border-line-strong px-3 text-sm font-semibold ' +
            (density ? 'bg-brand text-white' : 'bg-surface text-brand-ink hover:bg-ground')}>
          <Grid2X2 size={17}/> Densitate
        </button>
        {precise && <button type="button" aria-expanded={filtersOpen} aria-controls={filtersId}
          onClick={() => setFiltersOpen(open => !open)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line-strong px-3 text-sm font-semibold text-brand-ink hover:bg-ground">
          <SlidersHorizontal size={17}/> {filterCount ? `Filtre (${filterCount})` : 'Filtre'}
        </button>}
        {precise && !failed && <MemberSearch onSelect={() => {
          select(null);
          setShowDensity(false);
          selectCell(null);
          setFiltersOpen(false);
          setFilters(emptyFilters);
          requestFocus(value => value + 1);
        }}/>}
        {snapshot && <span className="hidden items-center gap-2 text-sm text-ink-soft sm:ml-auto sm:flex">
          <span className="size-2 rounded-full bg-emerald-500 ring-4 ring-emerald-100"/>Actualizare automată
        </span>}
      </div>}

      {precise && !nearbyQuery && <MapFilterControls id={filtersId} open={filtersOpen} filters={filters} options={directory?.options} onChange={changeFilters}/>}
      <div aria-busy={busy} className="relative isolate overflow-hidden h-[clamp(390px,calc(100dvh-23rem),900px)] bg-ground sm:h-[clamp(460px,calc(100dvh-21rem),960px)]">
        {failed ? <div className="grid h-full place-content-center justify-items-center gap-3 p-6 text-center">
          <p role="alert">Harta nu poate fi actualizată. Verifică accesul și conexiunea.</p>
          <button onClick={retry} className="rounded-xl bg-brand px-4 py-2 text-white">Încearcă din nou</button>
        </div> : !snapshot ? <Loading/> : populated ? <>
          <MapCanvas data={snapshot} mode={mode} density={density} selectedCell={selectedCell} onCellSelect={selectCell}
            focus={nearbyQuery ? undefined : focus.target} focusKey={!nearbyQuery && memberId ? `${memberId}:${focusRequest}` : null}
            onSelect={selectPoint} nearbyQuery={nearbyQuery} nearbyResult={nearby?.data}/>
          {!nearbyQuery && !busy && !density && !memberId && active &&
            <OccupantPanel key={active.id} point={active} filters={filters} close={() => select(null)} onNearby={openNearby}/>}
        </> : <div className="grid h-full place-content-center justify-items-center gap-3 p-6 text-center">
          <MapPinned size={40} className="text-ink-muted"/>
          <h2 className="font-display text-2xl font-semibold">{precise ? (filterCount > 0 ? 'Nicio poziție pentru filtrele alese' : 'Nicio poziție precisă încă') : 'Nicio zonă de afișat'}</h2>
          <p className="max-w-md text-sm text-ink-soft">{precise
            ? (filterCount > 0 ? 'Schimbă filtrele pentru a vedea alte rezultate.' :
              'Verifică adresele lipsă sau aproximative. Pozițiile noi vor apărea automat aici.')
            : 'Zonele cu prea puține adrese sunt ascunse pentru a proteja identitatea persoanelor.'}</p>
        </div>}
        {density && directory && selectedCell && !busy && <DensityAddressPanel key={cellKey(selectedCell)}
          cell={selectedCell} directory={directory} filters={filters}
          close={() => {
            const key = cellKey(selectedCell);
            selectCell(null);
            requestAnimationFrame(() => document.querySelector<SVGElement>(`[data-density-cell="${key}"]`)?.focus());
          }}/>}
        {!nearbyQuery && memberId && directory && !busy && <FocusedMemberPanel key={memberId} member={focus.member} point={focus.point}
          failed={focus.failed} canEdit={canEdit} close={closeFocus} refresh={retry} onNearby={openNearby}/>}
        {nearbyQuery && directory && <NearbyPanel query={nearbyQuery} result={nearby?.data} error={nearby?.error}
          canConfigure={canConfigure}
          changeRadius={radius => setNearbyQuery({ ...nearbyQuery, radius })}
          editChurch={() => setChurchEditor({ initial: nearby?.data?.origin ?? undefined, fallback: directory.points[0] })}
          close={() => setNearbyQuery(null)}/>}
        {busy && <div role="status" className="absolute inset-0 z-[2] grid place-items-center bg-surface/90 text-sm font-medium">
          Se actualizează rezultatele…
        </div>}
        {precise && params.has('memberId') && !memberId && <p role="alert"
          className="absolute bottom-7 left-3 rounded-lg bg-surface p-3 text-sm">Linkul către membru este invalid.</p>}
      </div>

      {!nearbyQuery && (directory || (overview && density)) && <footer className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line px-4 py-3 text-sm text-ink-soft">
        {density ? <div className="flex flex-wrap items-center gap-x-3 gap-y-2" aria-label="Legenda densității">
          <span className="font-medium">{mode === 'households' ? 'Gospodării' : 'Persoane'} pe zonă</span>
          {densityBands.filter(band => precise || band.min >= 5).map(band =>
            <span key={band.min} className="flex items-center gap-1">
              <span className="size-3 rounded-sm border border-slate-400" style={{ backgroundColor: band.color }}/>
              {band.label}
            </span>)}
        </div> : <>
          <span className="flex items-center gap-2"><span className="size-3 rounded-full bg-teal-700 ring-2 ring-teal-200"/>Grup de poziții</span>
          <span className="flex items-center gap-2"><span className="size-3 rounded-full bg-[#21456b] ring-1 ring-line-strong"/>Poziție individuală</span>
          {mode === 'households' && <span className="flex items-center gap-2"><span className="size-3 rounded-full bg-amber-700"/>{busy ? '–' : sum('uncertain')} de verificat</span>}
        </>}
        {directory && <Link className="font-medium text-brand-ink hover:underline sm:ml-auto" href="/dashboard/community-map/address-quality">
          Persoane fără poziție precisă · {busy ? '–' : directory.unplaced}
        </Link>}
      </footer>}
    </section>
    {density && snapshot && <p className="mt-3 text-sm text-ink-soft">Densitatea include doar adresele cu poziție la număr stradal sau confirmată manual.
      {precise && ' Selectează o zonă colorată pentru a vedea adresele.'}</p>}
    {directory && !density && !nearbyQuery && <p className="mt-3 text-sm text-ink-soft">{mode === 'people'
      ? 'Selectează un grup pentru a apropia harta sau un pin pentru a vedea cine locuiește acolo.'
      : 'Gospodăriile sunt estimate după adresă, inclusiv bloc, scară și apartament. Cazurile incerte sunt numărate separat.'}</p>}
    <GeocodingAttribution/>
    {churchEditor && canConfigure && <ChurchLocationDialog {...churchEditor}
      close={() => setChurchEditor(undefined)} saved={() => { setChurchEditor(undefined); retry(); }}/>}
  </div>;
}
