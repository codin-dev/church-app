'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import { LocateFixed, Minus, Plus } from 'lucide-react';
import type { FocusTarget } from './useMemberFocus';
import type { Mode, Snapshot } from './useLiveMap';
import { cellKey, densityCells, densityColor, type CellPosition } from './density';
import type { NearbyQuery, NearbyResult } from './useNearby';
import { drawNearby } from './nearbyLayer';
import './communityMap.css';

interface Props {
  data: Snapshot;
  mode: Mode;
  density: boolean;
  selectedCell: CellPosition | null;
  onCellSelect: (cell: CellPosition | null) => void;
  focus?: FocusTarget;
  focusKey: string | null;
  onSelect: (id: number | null) => void;
  nearbyQuery: NearbyQuery | null;
  nearbyResult?: NearbyResult;
}

function badge(count: number, kind: 'cluster' | 'point' | 'area', uncertain = false, focused = false) {
  const size = kind === 'cluster' ? (count >= 100 ? 56 : 46) : 34;
  return L.divIcon({
    className: 'community-badge community-' + kind + (uncertain ? ' community-uncertain' : '') +
      (focused ? ' community-focus' : ''),
    iconSize: [size, size], iconAnchor: [size / 2, kind === 'point' ? size + 4 : size / 2],
    html: '<span>' + count + '</span>',
  });
}

function bounds(data: Snapshot, density: boolean) {
  const result = L.latLngBounds([]);
  if (density) {
    const { cells, size } = densityCells(data, 'people');
    for (const cell of cells) result.extend(areaBounds(cell, size));
    return result;
  }
  if ('points' in data) {
    for (const p of data.points) result.extend([p.latitude, p.longitude]);
  } else {
    for (const cell of data.cells) result.extend(areaBounds(cell, data.cellSizeDegrees));
  }
  return result;
}

function areaBounds(cell: { x: number; y: number }, size: number) {
  return L.latLngBounds([cell.y * size, cell.x * size], [(cell.y + 1) * size, (cell.x + 1) * size]);
}

function panForPanel(map: L.Map, position: L.LatLng) {
  const { x, y } = map.getSize();
  const target = window.matchMedia('(min-width: 640px)').matches
    ? L.point((x + 300) / 2, y / 2) : L.point(x / 2, y * 0.23);
  map.panBy(map.latLngToContainerPoint(position).subtract(target),
    { animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches });
}

function densityLayer(map: L.Map, data: Snapshot, mode: Mode,
  selectedCell: CellPosition | null, onSelect: Props['onCellSelect']) {
  const layer = L.layerGroup();
  const precise = 'points' in data;
  const { cells, size } = densityCells(data, mode);
  for (const cell of cells) {
    const color = densityColor(cell.count);
    const selected = selectedCell && cellKey(selectedCell) === cellKey(cell);
    const countLabel = mode === 'people'
      ? (cell.count === 1 ? 'O persoană' : cell.count + ' persoane')
      : (cell.count === 1 ? 'O gospodărie' : cell.count + ' gospodării');
    const box = areaBounds(cell, size);
    const rectangle = L.rectangle(box, {
      className: 'community-density-cell',
      color: selected ? '#9f1239' : color, fillColor: color,
      weight: selected ? 3 : 1.5, fillOpacity: 0.62, bubblingMouseEvents: false,
    }).bindTooltip(countLabel, { sticky: true });
    if (precise) {
      const open = () => {
        onSelect({ x: cell.x, y: cell.y });
        panForPanel(map, box.getCenter());
      };
      rectangle.on('click', open).on('add', () => {
        const path = rectangle.getElement();
        if (!path) return;
        path.setAttribute('tabindex', '0');
        path.setAttribute('role', 'button');
        path.setAttribute('aria-label', countLabel + '. Deschide adresele zonei');
        path.setAttribute('aria-pressed', selected ? 'true' : 'false');
        path.setAttribute('data-density-cell', cellKey(cell));
        const activate = (event: Event) => {
          const key = (event as KeyboardEvent).key;
          if (key !== 'Enter' && key !== ' ') return;
          event.preventDefault();
          event.stopPropagation();
          open();
        };
        path.addEventListener('keydown', activate);
        rectangle.once('remove', () => path.removeEventListener('keydown', activate));
      });
    } else rectangle.bindPopup(countLabel);
    rectangle.addTo(layer);
  }
  return layer;
}

function layerFor(map: L.Map, data: Snapshot, mode: Mode, onSelect: Props['onSelect'], focusedId?: number) {
  if ('cells' in data) {
    const areas = L.layerGroup();
    for (const cell of data.cells) {
      const box = areaBounds(cell, data.cellSizeDegrees);
      L.rectangle(box, { color: '#0f766e', weight: 2, fillOpacity: 0.24 }).addTo(areas);
      L.marker(box.getCenter(), { icon: badge(cell.count, 'area'), interactive: false, keyboard: false }).addTo(areas);
    }
    return areas;
  }

  const weights = new Map<L.Marker, number>();
  const clusters = L.markerClusterGroup({
    maxClusterRadius: 56, showCoverageOnHover: false, spiderfyOnMaxZoom: true,
    animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    iconCreateFunction: cluster => badge(cluster.getAllChildMarkers()
      .reduce((sum, marker) => sum + (weights.get(marker) ?? 0), 0), 'cluster'),
  });
  const layer = L.layerGroup([clusters]);
  const markers: L.Marker[] = [];
  for (const p of data.points) {
    const focused = p.id === focusedId;
    const marker = L.marker([p.latitude, p.longitude], {
      icon: badge(p[mode], 'point', mode === 'households' && p.uncertain > 0, focused),
      zIndexOffset: focused ? 1000 : 0,
      title: mode === 'people' ? (p.people === 1 ? 'O persoană' : p.people + ' persoane')
        : (p.households === 1 ? 'O gospodărie' : p.households + ' gospodării'),
    }).on('click', () => {
      onSelect(p.id);
      panForPanel(map, marker.getLatLng());
    });
    weights.set(marker, p[mode]);
    if (focused) marker.addTo(layer);
    else markers.push(marker);
  }
  clusters.addLayers(markers);
  return layer;
}

function fitNearby(map: L.Map, bounds: L.LatLngBounds) {
  const desktop = window.matchMedia('(min-width: 640px)').matches;
  map.fitBounds(bounds, {
    paddingTopLeft: desktop ? [340, 24] : [24, 24],
    paddingBottomRight: desktop ? [36, 24] : [24, map.getSize().y * 0.6],
    maxZoom: 16, animate: false,
  });
}

export default function MapCanvas({ data, mode, density, selectedCell, onCellSelect, focus, focusKey, onSelect, nearbyQuery, nearbyResult }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const ref = useRef<L.Map | null>(null);
  const [error, setError] = useState(false);
  const extent = useRef(bounds(data, density));
  const lastFocus = useRef<string | null>(null);
  const nearbyFit = useRef<string | null>(null);
  const previousView = useRef<{ center: L.LatLng; zoom: number } | null>(null);
  const { latitude, longitude, kind, pointId } = focus ?? {};

  useEffect(() => {
    const map = L.map(host.current!, {
      zoomControl: false, minZoom: 3, maxZoom: 19, attributionControl: true,
    });
    ref.current = map;
    map.attributionControl.setPrefix(false);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, noWrap: true, referrerPolicy: 'strict-origin-when-cross-origin',
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    }).on('tileerror', () => setError(true)).on('tileload', () => setError(false)).addTo(map);
    if (extent.current.isValid()) {
      map.fitBounds(extent.current, { padding: [50, 60], maxZoom: 16, animate: false });
    } else if (nearbyResult?.origin) {
      map.setView([nearbyResult.origin.latitude, nearbyResult.origin.longitude], 12);
    } else if (focus) {
      map.setView([focus.latitude, focus.longitude], focus.kind === 'street' ? 15 : 12);
    }
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(host.current!);
    return () => {
      observer.disconnect();
      lastFocus.current = null;
      nearbyFit.current = null;
      previousView.current = null;
      map.remove();
      ref.current = null;
    };
  }, []);

  useEffect(() => {
    const map = ref.current!;
    if (nearbyQuery) {
      previousView.current ??= { center: map.getCenter(), zoom: map.getZoom() };
      const drawn = nearbyResult && drawNearby(map, nearbyQuery, nearbyResult);
      if (!drawn || !nearbyResult?.origin) return;
      extent.current = drawn.bounds;
      const key = [nearbyQuery.memberId, nearbyQuery.radius, nearbyResult.origin.latitude, nearbyResult.origin.longitude].join(',');
      if (nearbyFit.current !== key) {
        nearbyFit.current = key;
        fitNearby(map, drawn.bounds);
      }
      return () => { drawn.layer.remove(); };
    }
    if (previousView.current) {
      const { center, zoom } = previousView.current;
      map.setView(center, zoom, { animate: false });
      previousView.current = null;
      nearbyFit.current = null;
    }
    extent.current = bounds(data, density);
    const layer = (density
      ? densityLayer(map, data, mode, selectedCell, onCellSelect)
      : layerFor(map, data, mode, onSelect, pointId)).addTo(map);
    const clear = () => { if (density) onCellSelect(null); else onSelect(null); };
    map.on('click', clear);
    return () => { map.off('click', clear); layer.remove(); };
  }, [data, mode, density, selectedCell, onCellSelect, onSelect, pointId, nearbyQuery, nearbyResult]);

  useEffect(() => {
    const map = ref.current!;
    if (!focusKey) { lastFocus.current = null; return; }
    if (latitude === undefined || longitude === undefined || !kind) return;
    const position = L.latLng(latitude, longitude);
    const key = [focusKey, latitude, longitude, kind].join(',');
    if (lastFocus.current !== key) {
      lastFocus.current = key;
      const zoom = kind === 'exact' ? 18 : kind === 'street' ? 15 : 12;
      const { y } = map.getSize();
      const offset = window.matchMedia('(min-width: 640px)').matches
        ? L.point(140, 0) : L.point(0, -y * 0.26);
      const center = map.unproject(map.project(position, zoom).subtract(offset), zoom);
      map.setView(center, zoom, { animate: false });
    }
    if (kind !== 'exact') {
      const area = L.circle(position, {
        radius: kind === 'street' ? 200 : 1500, color: '#b45309',
        weight: 2, dashArray: '6 6', fillOpacity: 0.07, interactive: false,
      }).addTo(map);
      return () => { area.remove(); };
    }
  }, [focusKey, latitude, longitude, kind]);

  return <>
    <div ref={host} className="community-canvas absolute inset-0 isolate" role="region" aria-label={nearbyQuery ? "Harta distanțelor" : density ? "Harta de densitate" : "Harta comunității"}/>
    <div className="absolute right-3 top-3 flex flex-col divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-md">
      <button className="p-3 hover:bg-ground" aria-label="Apropie" onClick={() => ref.current?.zoomIn()}><Plus size={19}/></button>
      <button className="p-3 hover:bg-ground" aria-label="Depărtează" onClick={() => ref.current?.zoomOut()}><Minus size={19}/></button>
      <button className="p-3 hover:bg-ground" aria-label="Încadrează toate pozițiile" title="Încadrează toate pozițiile"
        disabled={nearbyQuery ? !nearbyResult?.origin : !('cells' in data ? data.cells.length : data.points.length)}
        onClick={() => {
          if (!ref.current) return;
          if (nearbyQuery) fitNearby(ref.current, extent.current);
          else ref.current.fitBounds(extent.current, { padding: [50, 60], maxZoom: 16 });
        }}><LocateFixed size={19}/></button>
    </div>
    {error && <span className="absolute bottom-7 left-3 rounded-lg bg-surface p-2 text-sm" role="alert">Fundalul hărții nu s-a încărcat complet.</span>}
  </>;
}
