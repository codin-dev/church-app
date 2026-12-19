'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import { LocateFixed, Minus, Plus } from 'lucide-react';
import type { FocusTarget } from './useMemberFocus';
import type { Mode, Snapshot } from './useLiveMap';
import { densityCells, densityColor } from './density';
import './communityMap.css';

interface Props {
  data: Snapshot;
  mode: Mode;
  density: boolean;
  focus?: FocusTarget;
  focusKey: string | null;
  onSelect: (id: number | null) => void;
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

function densityLayer(data: Snapshot, mode: Mode) {
  const layer = L.layerGroup();
  const { cells, size } = densityCells(data, mode);
  for (const cell of cells) {
    const color = densityColor(cell.count);
    const countLabel = mode === 'people'
      ? (cell.count === 1 ? 'O persoană' : cell.count + ' persoane')
      : (cell.count === 1 ? 'O gospodărie' : cell.count + ' gospodării');
    L.rectangle(areaBounds(cell, size), {
      className: 'community-density-cell',
      color, fillColor: color, weight: 1.5, fillOpacity: 0.62,
    }).bindTooltip(countLabel, { sticky: true }).bindPopup(countLabel).addTo(layer);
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
      // Keep the selected marker clear of the details panel.
      const { x, y } = map.getSize();
      const target = window.matchMedia('(min-width: 640px)').matches
        ? L.point((x + 300) / 2, y / 2) : L.point(x / 2, y * 0.23);
      map.panBy(map.latLngToContainerPoint(marker.getLatLng()).subtract(target),
        { animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches });
    });
    weights.set(marker, p[mode]);
    if (focused) marker.addTo(layer);
    else markers.push(marker);
  }
  clusters.addLayers(markers);
  return layer;
}

export default function MapCanvas({ data, mode, density, focus, focusKey, onSelect }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const ref = useRef<L.Map | null>(null);
  const [error, setError] = useState(false);
  const extent = useRef(bounds(data, density));
  const lastFocus = useRef<string | null>(null);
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
    } else if (focus) {
      map.setView([focus.latitude, focus.longitude], focus.kind === 'street' ? 15 : 12);
    }
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(host.current!);
    return () => {
      observer.disconnect();
      lastFocus.current = null;
      map.remove();
      ref.current = null;
    };
  }, []);

  useEffect(() => {
    const map = ref.current!;
    extent.current = bounds(data, density);
    const layer = (density ? densityLayer(data, mode) : layerFor(map, data, mode, onSelect, pointId)).addTo(map);
    const clear = () => onSelect(null);
    map.on('click', clear);
    return () => { map.off('click', clear); layer.remove(); };
  }, [data, mode, density, onSelect, pointId]);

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
    <div ref={host} className="community-canvas absolute inset-0 isolate" role="region" aria-label={density ? "Harta de densitate" : "Harta comunității"}/>
    <div className="absolute right-3 top-3 flex flex-col divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-md">
      <button className="p-3 hover:bg-ground" aria-label="Apropie" onClick={() => ref.current?.zoomIn()}><Plus size={19}/></button>
      <button className="p-3 hover:bg-ground" aria-label="Depărtează" onClick={() => ref.current?.zoomOut()}><Minus size={19}/></button>
      <button className="p-3 hover:bg-ground" aria-label="Încadrează toate pozițiile" title="Încadrează toate pozițiile"
        disabled={!('cells' in data ? data.cells.length : data.points.length)}
        onClick={() => ref.current?.fitBounds(extent.current, { padding: [50, 60], maxZoom: 16 })}><LocateFixed size={19}/></button>
    </div>
    {error && <span className="absolute bottom-7 left-3 rounded-lg bg-surface p-2 text-sm" role="alert">Fundalul hărții nu s-a încărcat complet.</span>}
  </>;
}
